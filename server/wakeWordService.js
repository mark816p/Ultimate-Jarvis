import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT_DIR, getSettings } from './config.js';
import { broadcastEvent } from './events.js';
import * as sttService from './sttService.js';
import * as localSttService from './localSttService.js';
import * as ttsService from './ttsService.js';
import * as llmService from './llmService.js';
import * as obsidianMemory from './obsidianMemory.js';
import * as voiceReflexes from './voiceReflexes.js';
import * as conversationStore from './conversationStore.js';
import { createSentenceChunker } from './speechChunker.js';

const execFileAsync = promisify(execFile);

const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 320; // 20ms @ 16kHz
const FRAME_BYTES = FRAME_SAMPLES * 2; // 640 bytes (s16le mono)
const VENV_PYTHON = path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe');
const FRONTEND_WORKER_SCRIPT = path.join(ROOT_DIR, 'server', 'voiceFrontendWorker.py');
const PRE_ROLL_FRAMES = 20; // 400ms
const SILENCE_HANGOVER_MS = 380;
const MAX_SEGMENT_MS = 5000;
const MIN_ACTIVE_SPEECH_MS = 160;
const ROLLING_WINDOW_MS = 3 * 60 * 1000;
const AMBIENT_FRESHNESS_MS = 45 * 1000;
const MAX_ROLLING_ENTRIES = 30;
const MAX_STT_QUEUE = 2;

const state = {
  enabled: false,
  status: 'stopped', // 'stopped' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error'
  device: '',
  devices: [],
  lastError: null,
  followUpUntil: 0,
  lastWakeAt: null,
};

let ffmpegProc = null;
let ffplayProc = null;
let frontendProc = null;
let frontendRestartTimer = null;
let frontendStdoutCarry = '';
let frontendFallbackPermanent = false;
const frontendFailures = [];
const frontendState = {
  alive: false,
  wakeModel: false,
  vad: 'rms',
};
let lastEarconAt = 0;
let restartTimer = null;
let intentionalStop = false;
let isSpeaking = false;
let echoCooldownUntil = 0;

let pcmCarry = Buffer.alloc(0);
let preRoll = [];
let inSpeech = false;
let speechChunks = [];
let speechStartAt = 0;
let lastVoiceAt = 0;
let activeSpeechMs = 0;

const sttQueue = [];
let sttBusy = false;

const rollingTranscript = [];

let callbacks = {
  onExchange: null,
  getChatHistory: null,
};

function pruneRollingTranscript() {
  const cutoff = Date.now() - ROLLING_WINDOW_MS;
  while (rollingTranscript.length > 0 && rollingTranscript[0].tsMs < cutoff) {
    rollingTranscript.shift();
  }
  while (rollingTranscript.length > MAX_ROLLING_ENTRIES) {
    rollingTranscript.shift();
  }
}

function addRollingEntry({ text, role = 'ambient', triggered = false }) {
  pruneRollingTranscript();
  const entry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    tsMs: Date.now(),
    text: String(text || '').trim(),
    role,
    triggered,
    consumed: false,
  };
  rollingTranscript.push(entry);
  broadcastEvent('wake_transcript', {
    entry,
    rollingTranscript: getRollingTranscript(),
  });
  return entry;
}

export function getRollingTranscript() {
  pruneRollingTranscript();
  return rollingTranscript.map(({ id, timestamp, text, role, triggered }) => ({
    id,
    timestamp,
    text,
    role,
    triggered,
  }));
}

export function clearRollingTranscript() {
  rollingTranscript.length = 0;
  broadcastEvent('wake_transcript', { entry: null, rollingTranscript: [] });
  return [];
}

function emitStatus() {
  broadcastEvent('wake_status', getStatus());
}

export function getStatus() {
  return {
    enabled: state.enabled,
    state: state.status,
    device: state.device,
    devices: state.devices,
    lastError: state.lastError,
    followUpActive: Date.now() < state.followUpUntil,
    followUpUntil: state.followUpUntil || null,
    lastWakeAt: state.lastWakeAt,
    stt: localSttService.getStatus(),
    frontend: {
      alive: frontendState.alive,
      wakeModel: frontendState.wakeModel,
      vad: frontendState.vad,
    },
    rollingTranscript: getRollingTranscript(),
  };
}

/**
 * List DirectShow audio input devices using ffmpeg.
 */
export async function listAudioInputDevices() {
  if (process.platform !== 'win32') return [];
  try {
    const res = await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'],
      { windowsHide: true, timeout: 6000 }
    ).catch((err) => err);

    const output = `${res?.stdout || ''}\n${res?.stderr || ''}`;
    const devices = [];
    for (const line of output.split(/\r?\n/)) {
      if (!line.includes('(audio)')) continue;
      const m = line.match(/"([^"]+)"\s+\(audio\)/);
      if (m && m[1] && !devices.includes(m[1])) {
        devices.push(m[1]);
      }
    }
    state.devices = devices;
    return devices;
  } catch (err) {
    state.lastError = `Device scan failed: ${err.message}`;
    return [];
  }
}

/**
 * Wrap raw 16kHz 16-bit mono PCM into a standard 44-byte RIFF/WAV buffer.
 */
function pcmToWav(pcmBuffer) {
  const header = Buffer.alloc(44);
  const dataLen = pcmBuffer.length;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt16LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(dataLen, 40);
  return Buffer.concat([header, pcmBuffer]);
}

let cachedEarconPath = null;

function ensureEarconFile() {
  if (cachedEarconPath && fs.existsSync(cachedEarconPath)) {
    return cachedEarconPath;
  }
  const totalSamples = Math.floor(SAMPLE_RATE * 0.085);
  const pcm = Buffer.alloc(totalSamples * 2);
  const half = Math.floor(totalSamples / 2);
  for (let i = 0; i < totalSamples; i++) {
    const freq = i < half ? 880 : 1320;
    const localIdx = i < half ? i : i - half;
    const localLen = i < half ? half : totalSamples - half;
    const env = Math.sin((Math.PI * localIdx) / Math.max(1, localLen));
    const val = Math.round(Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE) * 5200 * env);
    pcm.writeInt16LE(val, i * 2);
  }
  const wav = pcmToWav(pcm);
  const earconPath = path.join(os.tmpdir(), 'jarvis-earcon-cached.wav');
  fs.writeFileSync(earconPath, wav);
  cachedEarconPath = earconPath;
  return cachedEarconPath;
}

/**
 * Play a subtle 85ms two-note sci-fi chime (880Hz -> 1320Hz) for instant wake feedback.
 */
function playWakeEarcon() {
  const now = Date.now();
  if (now - lastEarconAt < 3000) return;
  lastEarconAt = now;
  try {
    const earconPath = ensureEarconFile();
    spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', earconPath], {
      windowsHide: true,
      stdio: 'ignore',
    });
  } catch {}
}

function computeRms(frameBuf) {
  let sumSq = 0;
  for (let i = 0; i < frameBuf.length; i += 2) {
    const sample = frameBuf.readInt16LE(i);
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / FRAME_SAMPLES);
}

function buildWakeRegex(phrase) {
  const clean = String(phrase || 'jarvis')
    .trim()
    .toLowerCase();
  if (!clean || clean === 'jarvis') {
    return /\b(?:(?:hey|hi|hello|ok|okay|yo)[\s,]+)?(jarvis|j\.a\.r\.v\.i\.s\.?|jarves|jarvish|chavez)\b/i;
  }
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b(?:(?:hey|hi|hello|ok|okay|yo)[\\s,]+)?(${escaped})\\b`, 'i');
}

function stripWakePhrase(text, phrase) {
  const rx = buildWakeRegex(phrase);
  return String(text || '')
    .replace(rx, '')
    .replace(/^[,.\s:;-]+/, '')
    .trim();
}

function isBareGreetingOrSummon(trailingText) {
  const t = String(trailingText || '')
    .replace(/[\s.!?,]+$/g, '')
    .trim();
  if (!t) return true;
  return /^(hey|hi|hello|good\s+(?:morning|afternoon|evening)|you\s+there|are\s+you\s+there|sir)$/i.test(
    t
  );
}

function resetVadSegment() {
  inSpeech = false;
  speechChunks = [];
  speechStartAt = 0;
  lastVoiceAt = 0;
  activeSpeechMs = 0;
}

function enqueuePcmSegment(pcmBuffer) {
  if (sttQueue.length >= MAX_STT_QUEUE) {
    sttQueue.shift();
  }
  sttQueue.push(pcmBuffer);
  drainSttQueue().catch(() => {});
}

async function drainSttQueue() {
  if (sttBusy || sttQueue.length === 0) return;
  sttBusy = true;
  try {
    while (sttQueue.length > 0) {
      const pcm = sttQueue.shift();
      if (state.enabled && !isSpeaking) {
        state.status = 'transcribing';
        emitStatus();
      }
      try {
        const { transcript } = await sttService.transcribePcm16k(pcm);
        const clean = String(transcript || '').trim();
        if (clean) {
          await handleTranscriptSegment(clean, { speak: true });
        }
      } catch (err) {
        console.warn('[WakeWord] STT error:', err.message);
      }
    }
  } finally {
    sttBusy = false;
    if (state.enabled && !isSpeaking && state.status !== 'thinking') {
      state.status = 'listening';
      emitStatus();
    }
  }
}

/**
 * Play MP3 audio headlessly via ffplay on the host machine with echo suppression.
 */
export async function playAudioBufferHeadless(audioBuffer) {
  stopSpeaking();
  if (!audioBuffer || audioBuffer.length === 0) return;

  const settings = getSettings();
  const tmpPath = path.join(os.tmpdir(), `jarvis-wake-${Date.now()}.mp3`);
  fs.writeFileSync(tmpPath, audioBuffer);

  isSpeaking = true;
  resetVadSegment();
  state.status = 'speaking';
  emitStatus();

  await new Promise((resolve) => {
    const child = spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', tmpPath], {
      windowsHide: true,
      stdio: 'ignore',
    });
    ffplayProc = child;

    const finish = () => {
      if (ffplayProc === child) ffplayProc = null;
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
      isSpeaking = false;
      echoCooldownUntil = Date.now() + 600;
      const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
      state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;
      state.status = state.enabled ? 'listening' : 'stopped';
      emitStatus();
      resolve();
    };

    child.on('error', (err) => {
      console.warn('[WakeWord] ffplay error:', err.message);
      finish();
    });
    child.on('close', finish);
  });
}

/**
 * Stream TTS directly into ffplay stdin (pipe:0) with zero temp MP3 writes,
 * starting playback on the first ElevenLabs chunk or hitting LRU cache instantaneously.
 */
export async function speakTextHeadless(rawText, options = {}) {
  const result = await ttsService.synthesizeSpeechStream(rawText, options);
  stopSpeaking();

  const settings = getSettings();
  isSpeaking = true;
  resetVadSegment();
  state.status = 'speaking';
  emitStatus();

  await new Promise((resolve) => {
    const child = spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-i', 'pipe:0'], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    ffplayProc = child;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (ffplayProc === child) ffplayProc = null;
      isSpeaking = false;
      echoCooldownUntil = Date.now() + 600;
      const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
      state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;
      state.status = state.enabled ? 'listening' : 'stopped';
      emitStatus();
      resolve();
    };

    child.stdin?.on('error', () => {});
    child.on('error', (err) => {
      console.warn('[WakeWord] ffplay pipe error:', err.message);
      finish();
    });
    child.on('close', finish);

    (async () => {
      try {
        if (result.cachedBuffer) {
          child.stdin?.end(result.cachedBuffer);
          return;
        }
        const chunks = [];
        for await (const chunk of result.webStream) {
          const buf = Buffer.from(chunk);
          if (result.cacheKey) chunks.push(buf);
          if (finished || !child.stdin?.writable) break;
          child.stdin.write(buf);
        }
        if (child.stdin?.writable) child.stdin.end();
        if (result.cacheKey && chunks.length > 0) {
          ttsService.storeTtsCache(result.cacheKey, Buffer.concat(chunks));
        }
      } catch (err) {
        console.warn('[WakeWord] Headless TTS pipe stream failed:', err.message);
        try {
          child.stdin?.end();
        } catch {}
      }
    })();
  });
}

/**
 * Stream multiple prefetched TTS sentences sequentially into a single ffplay stdin pipe.
 */
export function createHeadlessSpeechStream(options = {}) {
  const synthQueue = [];
  let started = false;
  let ended = false;
  let aborted = false;
  let writing = false;
  let child = null;
  let finishFn = null;
  let donePromise = Promise.resolve();
  let resolveFinishWait = null;

  const ensureStarted = () => {
    if (started) return;
    started = true;
    stopSpeaking();

    const settings = getSettings();
    isSpeaking = true;
    resetVadSegment();
    state.status = 'speaking';
    emitStatus();

    donePromise = new Promise((resolve) => {
      resolveFinishWait = resolve;
      const proc = spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-i', 'pipe:0'], {
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      child = proc;
      ffplayProc = proc;

      let finished = false;
      finishFn = () => {
        if (finished) return;
        finished = true;
        aborted = true;
        if (ffplayProc === proc) ffplayProc = null;
        isSpeaking = false;
        echoCooldownUntil = Date.now() + 600;
        const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
        state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;
        state.status = state.enabled ? 'listening' : 'stopped';
        emitStatus();
        resolve();
      };

      proc.stdin?.on('error', () => {});
      proc.on('error', (err) => {
        console.warn('[WakeWord] ffplay stream pipe error:', err.message);
        finishFn();
      });
      proc.on('close', finishFn);
    });
  };

  const pump = async () => {
    if (writing || !started) return;
    writing = true;
    try {
      while (synthQueue.length > 0 && !aborted) {
        const synthPromise = synthQueue.shift();
        const result = await synthPromise;
        if (!result || result.error || aborted || !child?.stdin?.writable) {
          if (result?.error) {
            console.warn('[WakeWord] Sentence TTS synth error:', result.error.message);
          }
          continue;
        }
        try {
          if (result.cachedBuffer) {
            child.stdin.write(result.cachedBuffer);
          } else if (result.webStream) {
            const chunks = [];
            for await (const chunk of result.webStream) {
              const buf = Buffer.from(chunk);
              if (result.cacheKey) chunks.push(buf);
              if (aborted || !child?.stdin?.writable) break;
              child.stdin.write(buf);
            }
            if (result.cacheKey && chunks.length > 0) {
              ttsService.storeTtsCache(result.cacheKey, Buffer.concat(chunks));
            }
          }
        } catch (writeErr) {
          console.warn('[WakeWord] Stream TTS write error:', writeErr.message);
        }
      }
      if (ended && child?.stdin?.writable) {
        try {
          child.stdin.end();
        } catch {}
      }
    } finally {
      writing = false;
      if ((synthQueue.length > 0 && !aborted) || (ended && synthQueue.length === 0 && child?.stdin?.writable)) {
        // Re-check if more items arrived or end() was called mid-loop
        if (synthQueue.length > 0 && !aborted) {
          pump();
        } else if (ended && child?.stdin?.writable) {
          try {
            child.stdin.end();
          } catch {}
        }
      }
    }
  };

  return {
    push(text) {
      const clean = String(text || '').trim();
      if (!clean || ended || aborted) return;
      ensureStarted();
      const synthPromise = ttsService
        .synthesizeSpeechStream(clean, options)
        .catch((error) => ({ error }));
      synthQueue.push(synthPromise);
      pump();
    },
    end() {
      ended = true;
      if (!started) {
        if (resolveFinishWait) resolveFinishWait();
        return;
      }
      if (!writing && synthQueue.length === 0 && child?.stdin?.writable) {
        try {
          child.stdin.end();
        } catch {}
      } else {
        pump();
      }
    },
    get done() {
      return donePromise;
    },
  };
}

export function stopSpeaking() {
  if (ffplayProc) {
    try {
      ffplayProc.kill('SIGTERM');
    } catch {}
    ffplayProc = null;
  }
  isSpeaking = false;
  echoCooldownUntil = Date.now() + 300;
  if (state.enabled && state.status === 'speaking') {
    state.status = 'listening';
    emitStatus();
  }
}

/**
 * Core wake word detection, instant reflexes, and rolling-transcript mid-conversation jumping.
 */
export async function handleTranscriptSegment(rawText, { speak = true } = {}) {
  const cleanRaw = String(rawText || '').trim();
  if (!cleanRaw) return { triggered: false, ignored: true };

  const settings = getSettings();
  const wakePhrase = settings.wakeWordPhrase || 'jarvis';
  const wakeRx = buildWakeRegex(wakePhrase);

  // Fast stop-speaking voice command
  if (/\b(jarvis\s+stop|stop\s+speaking|be\s+quiet|silence\s+jarvis)\b/i.test(cleanRaw)) {
    stopSpeaking();
    addRollingEntry({ text: cleanRaw, role: 'user', triggered: true });
    return { triggered: true, action: 'stopped_speaking', text: cleanRaw };
  }

  const matchedWake = wakeRx.test(cleanRaw);
  const inFollowUp = Date.now() < state.followUpUntil;

  if (!matchedWake && !inFollowUp) {
    const entry = addRollingEntry({ text: cleanRaw, role: 'ambient', triggered: false });
    return { triggered: false, entry };
  }

  // Wake word triggered (or active follow-up window)!
  const clean = sttService.normalizeJarvisTranscript(cleanRaw);
  state.lastWakeAt = new Date().toISOString();

  if (speak && settings.wakeHeadlessSpeak !== false) {
    playWakeEarcon();
  }

  const trailingText = matchedWake ? stripWakePhrase(clean, wakePhrase) : clean;
  const bareGreeting = isBareGreetingOrSummon(trailingText);

  // Collect ONLY fresh, unconsumed ambient entries (<= 45s) unless this is a bare greeting/summon
  const nowMs = Date.now();
  const priorAmbient = bareGreeting
    ? []
    : rollingTranscript.filter(
        (e) => e.role === 'ambient' && !e.consumed && nowMs - e.tsMs <= AMBIENT_FRESHNESS_MS
      );
  for (const e of priorAmbient) {
    e.consumed = true;
  }

  addRollingEntry({ text: clean, role: 'user', triggered: true });

  // Instant <50ms response for bare summons/greetings ("Jarvis", "Hi Jarvis", "Hey Jarvis")
  if (bareGreeting) {
    const ackReply = 'At your service, sir. How may I assist?';
    addRollingEntry({ text: ackReply, role: 'jarvis', triggered: true });
    const ackResult = {
      reply: ackReply,
      provider: 'system',
      model: 'wake-ack',
      latencyMs: 1,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [],
    };
    obsidianMemory.recordImmediateTurn(clean, ackReply, {
      source: 'wake_voice',
      model: 'wake-ack',
    });
    if (callbacks.onExchange) {
      callbacks.onExchange(clean, ackResult, 'wake_voice');
    }
    const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
    state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;

    if (speak && settings.wakeHeadlessSpeak !== false) {
      try {
        await speakTextHeadless(ackReply);
      } catch (err) {
        console.warn('[WakeWord] TTS ack failed:', err.message);
      }
    }
    return { triggered: true, reply: ackReply, usedAmbientCount: 0, ackOnly: true };
  }

  // Deterministic sub-10ms voice reflexes (tab switching, time/date, chat reset)
  const reflexResult = voiceReflexes.matchAndRunReflex(clean);
  if (reflexResult) {
    addRollingEntry({ text: reflexResult.reply, role: 'jarvis', triggered: true });
    obsidianMemory.recordImmediateTurn(clean, reflexResult.reply, {
      source: 'wake_voice',
      model: reflexResult.model,
      toolCalls: reflexResult.toolCalls,
    });
    if (callbacks.onExchange && !reflexResult.toolCalls?.some((t) => t.name === 'settings_control')) {
      callbacks.onExchange(clean, reflexResult, 'wake_voice');
    }
    const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
    state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;

    if (speak && settings.wakeHeadlessSpeak !== false) {
      try {
        await speakTextHeadless(reflexResult.reply);
      } catch {}
    }
    return {
      triggered: true,
      reply: reflexResult.reply,
      provider: reflexResult.provider,
      model: reflexResult.model,
      usedAmbientCount: 0,
      reflex: true,
    };
  }

  state.status = 'thinking';
  emitStatus();

  try {
    const ctx = conversationStore.getLlmContext(24);
    const history = ctx.recentMessages;

    const contextSections = [];
    if (ctx.summary) {
      contextSections.push(`# Earlier Conversation Summary (Persistent Thread: ${ctx.title})\n${ctx.summary}`);
    }
    if (priorAmbient.length > 0) {
      const ambientBlock = priorAmbient
        .map((item) => {
          const t = new Date(item.timestamp).toLocaleTimeString('en-US', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          return `[${t}] ${item.text}`;
        })
        .join('\n');

      contextSections.push(
        `# Recent Ambient Conversation Context (spoken within the last 45s right before the user addressed you)\n${ambientBlock}\n\nNote: Use this ambient context ONLY if the user's utterance refers to it (e.g., "that", "what command should we use", continuing the topic). Ignore it if unrelated.`
      );
    }

    const speakingEnabled = speak && settings.wakeHeadlessSpeak !== false;
    const speechStream = speakingEnabled ? createHeadlessSpeechStream() : null;
    let emittedChunks = 0;
    const chunker = speechStream
      ? createSentenceChunker((chunk) => {
          emittedChunks += 1;
          speechStream.push(chunk);
        })
      : null;

    const result = await llmService.chatStream({
      messages: [...history, { role: 'user', content: clean }],
      source: 'wake_voice',
      extraSystemContext: contextSections.join('\n\n'),
      onDelta: chunker ? (delta) => chunker.push(delta) : null,
    });

    addRollingEntry({ text: result.reply, role: 'jarvis', triggered: true });
    if (callbacks.onExchange) {
      callbacks.onExchange(clean, result, 'wake_voice');
    }
    conversationStore.maybeUpdateRollingSummary(llmService.runSmallTask).catch(() => {});

    const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 15));
    state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;

    if (speechStream && chunker) {
      try {
        chunker.flush();
        if (emittedChunks === 0 && result.reply) {
          speechStream.push(result.reply);
        }
        speechStream.end();
        await speechStream.done;
      } catch (ttsErr) {
        console.warn('[WakeWord] Headless TTS failed:', ttsErr.message);
      }
    }

    return {
      triggered: true,
      reply: result.reply,
      provider: result.provider,
      model: result.model,
      usedAmbientCount: priorAmbient.length,
    };
  } finally {
    if (state.enabled && !isSpeaking) {
      state.status = 'listening';
      emitStatus();
    }
  }
}

export async function simulateUtterance(text, { speak = false } = {}) {
  return await handleTranscriptSegment(text, { speak });
}

function stopFrontendWorker() {
  if (frontendRestartTimer) {
    clearTimeout(frontendRestartTimer);
    frontendRestartTimer = null;
  }
  if (frontendProc) {
    const proc = frontendProc;
    frontendProc = null;
    try {
      proc.stdin?.end();
    } catch {}
    try {
      proc.kill('SIGTERM');
    } catch {}
  }
  frontendState.alive = false;
  frontendStdoutCarry = '';
}

function handleFrontendLine(line) {
  const clean = String(line || '').trim();
  if (!clean) return;
  let msg;
  try {
    msg = JSON.parse(clean);
  } catch {
    return;
  }

  if (msg.type === 'ready') {
    frontendState.alive = true;
    frontendState.wakeModel = Boolean(msg.wake);
    frontendState.vad = msg.vad || 'webrtcvad';
    emitStatus();
    console.log(
      `[WakeWord] Voice frontend ready (vad=${frontendState.vad}, wakeModel=${frontendState.wakeModel})`
    );
  } else if (msg.type === 'wake') {
    if (!isSpeaking) {
      playWakeEarcon();
      state.followUpUntil = Date.now() + 8000;
      state.lastWakeAt = new Date().toISOString();
      emitStatus();
    }
  } else if (msg.type === 'segment' && msg.pcm_b64) {
    enqueuePcmSegment(Buffer.from(msg.pcm_b64, 'base64'));
  }
}

function spawnFrontendWorker() {
  if (frontendFallbackPermanent || frontendProc) return;
  if (!fs.existsSync(VENV_PYTHON) || !fs.existsSync(FRONTEND_WORKER_SCRIPT)) {
    frontendState.vad = 'rms';
    return;
  }

  frontendStdoutCarry = '';
  const proc = spawn(VENV_PYTHON, [FRONTEND_WORKER_SCRIPT], {
    windowsHide: true,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  frontendProc = proc;
  frontendState.alive = true;
  frontendState.vad = 'webrtcvad';

  proc.stdin.on('error', () => {});

  proc.stdout.on('data', (chunk) => {
    frontendStdoutCarry += chunk.toString('utf8');
    const lines = frontendStdoutCarry.split(/\r?\n/);
    frontendStdoutCarry = lines.pop() || '';
    for (const line of lines) {
      handleFrontendLine(line);
    }
  });

  proc.stderr.on('data', (chunk) => {
    const txt = chunk.toString('utf8').trim();
    if (txt) console.warn(`[VoiceFrontend stderr] ${txt}`);
  });

  proc.on('close', (code) => {
    if (frontendProc === proc) {
      frontendProc = null;
    }
    frontendState.alive = false;
    frontendState.wakeModel = false;

    if (intentionalStop || !state.enabled) {
      emitStatus();
      return;
    }

    const now = Date.now();
    frontendFailures.push(now);
    while (frontendFailures.length > 0 && now - frontendFailures[0] > 60000) {
      frontendFailures.shift();
    }

    if (frontendFailures.length >= 3) {
      frontendFallbackPermanent = true;
      frontendState.vad = 'rms';
      emitStatus();
      console.warn(
        `[WakeWord] Voice frontend exited ${frontendFailures.length} times in 60s (last code ${code}); falling back permanently to RMS VAD.`
      );
      return;
    }

    frontendState.vad = 'rms';
    emitStatus();
    if (!frontendRestartTimer) {
      frontendRestartTimer = setTimeout(() => {
        frontendRestartTimer = null;
        if (state.enabled && !intentionalStop && !frontendFallbackPermanent) {
          spawnFrontendWorker();
        }
      }, 1000);
    }
  });
}

function legacyProcessPcmChunk(chunk) {
  const settings = getSettings();
  const threshold = Number(settings.wakeSensitivity || 450);

  pcmCarry = Buffer.concat([pcmCarry, chunk]);
  while (pcmCarry.length >= FRAME_BYTES) {
    const frame = pcmCarry.subarray(0, FRAME_BYTES);
    pcmCarry = pcmCarry.subarray(FRAME_BYTES);

    const now = Date.now();
    if (isSpeaking || now < echoCooldownUntil) {
      preRoll = [];
      if (inSpeech) resetVadSegment();
      continue;
    }

    const rms = computeRms(frame);
    const isVoice = rms >= threshold;

    if (!inSpeech) {
      preRoll.push(Buffer.from(frame));
      if (preRoll.length > PRE_ROLL_FRAMES) preRoll.shift();

      if (isVoice) {
        inSpeech = true;
        speechStartAt = now;
        lastVoiceAt = now;
        activeSpeechMs = 20;
        speechChunks = [...preRoll];
        preRoll = [];
      }
    } else {
      speechChunks.push(Buffer.from(frame));
      if (isVoice) {
        lastVoiceAt = now;
        activeSpeechMs += 20;
      }

      const elapsed = now - speechStartAt;
      const silenceMs = now - lastVoiceAt;
      if (silenceMs >= SILENCE_HANGOVER_MS || elapsed >= MAX_SEGMENT_MS) {
        const pcm = Buffer.concat(speechChunks);
        const voiced = activeSpeechMs;
        resetVadSegment();
        if (voiced >= MIN_ACTIVE_SPEECH_MS) {
          enqueuePcmSegment(pcm);
        }
      }
    }
  }
}

function processPcmChunk(chunk) {
  if (!frontendFallbackPermanent && frontendProc?.stdin?.writable) {
    const muted = isSpeaking || Date.now() < echoCooldownUntil;
    try {
      frontendProc.stdin.write(muted ? Buffer.alloc(chunk.length) : chunk);
      return;
    } catch {}
  }
  legacyProcessPcmChunk(chunk);
}

function spawnCaptureProcess(deviceName) {
  if (ffmpegProc) {
    try {
      ffmpegProc.kill('SIGTERM');
    } catch {}
    ffmpegProc = null;
  }

  pcmCarry = Buffer.alloc(0);
  preRoll = [];
  resetVadSegment();

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'dshow',
    '-i',
    `audio=${deviceName}`,
    '-ac',
    '1',
    '-ar',
    String(SAMPLE_RATE),
    '-f',
    's16le',
    'pipe:1',
  ];

  const child = spawn('ffmpeg', args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  ffmpegProc = child;

  state.device = deviceName;
  state.status = 'listening';
  state.lastError = null;
  emitStatus();
  console.log(`[WakeWord] Listening on "${deviceName}" (phrase: "${getSettings().wakeWordPhrase || 'jarvis'}")`);

  let stderrTail = '';
  child.stdout.on('data', (chunk) => {
    processPcmChunk(chunk);
  });

  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-400);
  });

  child.on('error', (err) => {
    if (ffmpegProc === child) ffmpegProc = null;
    state.lastError = err.message;
    state.status = 'error';
    emitStatus();
    scheduleRestart();
  });

  child.on('close', (code) => {
    if (ffmpegProc === child) ffmpegProc = null;
    if (intentionalStop || !state.enabled) {
      state.status = 'stopped';
      emitStatus();
      return;
    }
    state.lastError = stderrTail.trim() || `Audio capture exited (code ${code})`;
    state.status = 'error';
    emitStatus();
    console.warn(`[WakeWord] Capture stopped (${state.lastError}); restarting in 4s...`);
    scheduleRestart();
  });
}

function scheduleRestart() {
  if (restartTimer || intentionalStop || !state.enabled) return;
  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (state.enabled && !intentionalStop) {
      start().catch(() => {});
    }
  }, 4000);
}

export async function start() {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  intentionalStop = false;
  state.enabled = true;
  spawnFrontendWorker();

  if (process.platform !== 'win32') {
    state.status = 'error';
    state.lastError = 'Always-on DirectShow capture is only supported on Windows.';
    emitStatus();
    return getStatus();
  }

  const devices = await listAudioInputDevices();
  const preferred = getSettings().wakeAudioDevice;
  const chosen =
    preferred && devices.includes(preferred) ? preferred : devices[0] || '';

  if (!chosen) {
    state.status = 'error';
    state.lastError = 'No microphone input device detected by ffmpeg.';
    emitStatus();
    return getStatus();
  }

  spawnCaptureProcess(chosen);
  return getStatus();
}

export function stop() {
  intentionalStop = true;
  state.enabled = false;
  state.followUpUntil = 0;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  if (ffmpegProc) {
    try {
      ffmpegProc.kill('SIGTERM');
    } catch {}
    ffmpegProc = null;
  }
  stopFrontendWorker();
  stopSpeaking();
  resetVadSegment();
  state.status = 'stopped';
  emitStatus();
  return getStatus();
}

export async function applySettings(settings) {
  if (!settings.wakeWordEnabled) {
    return stop();
  }
  const desiredDevice = settings.wakeAudioDevice || state.devices[0] || '';
  if (!state.enabled || !ffmpegProc || (desiredDevice && desiredDevice !== state.device)) {
    return await start();
  }
  emitStatus();
  return getStatus();
}

export async function init(opts = {}) {
  callbacks = {
    onExchange: opts.onExchange || null,
    getChatHistory: opts.getChatHistory || null,
  };
  const settings = getSettings();
  if (settings.wakeWordEnabled) {
    await start();
  } else {
    await listAudioInputDevices();
    state.enabled = false;
    state.status = 'stopped';
    emitStatus();
  }
}

export function shutdown() {
  stop();
}

export function openFollowUpWindow(seconds = 15) {
  const sec = Math.max(1, Number(seconds) || 15);
  state.followUpUntil = Date.now() + sec * 1000;
  emitStatus();
  return state.followUpUntil;
}
