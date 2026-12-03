import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { getSettings } from './config.js';
import { broadcastEvent } from './events.js';
import * as sttService from './sttService.js';
import * as ttsService from './ttsService.js';
import * as llmService from './llmService.js';

const execFileAsync = promisify(execFile);

const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 320; // 20ms @ 16kHz
const FRAME_BYTES = FRAME_SAMPLES * 2; // 640 bytes (s16le mono)
const PRE_ROLL_FRAMES = 20; // 400ms
const SILENCE_HANGOVER_MS = 1100;
const MAX_SEGMENT_MS = 8000;
const MIN_ACTIVE_SPEECH_MS = 350;
const ROLLING_WINDOW_MS = 3 * 60 * 1000;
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
    return /\b(?:hey\s+|ok\s+|okay\s+|yo\s+)?(jarvis|j\.a\.r\.v\.i\.s\.?|jarves|jarvish)\b/i;
  }
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b(?:hey\\s+|ok\\s+|okay\\s+|yo\\s+)?(${escaped})\\b`, 'i');
}

function stripWakePhrase(text, phrase) {
  const rx = buildWakeRegex(phrase);
  return String(text || '')
    .replace(rx, '')
    .replace(/^[,.\s:;-]+/, '')
    .trim();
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
      const wav = pcmToWav(pcm);
      if (state.enabled && !isSpeaking) {
        state.status = 'transcribing';
        emitStatus();
      }
      try {
        const { transcript } = await sttService.transcribeAudio(wav.toString('base64'), 'audio/wav');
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
      const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 12));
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
 * Core wake word detection and rolling-transcript mid-conversation jumping pipeline.
 */
export async function handleTranscriptSegment(rawText, { speak = true } = {}) {
  const clean = String(rawText || '').trim();
  if (!clean) return { triggered: false, ignored: true };

  const settings = getSettings();
  const wakePhrase = settings.wakeWordPhrase || 'jarvis';
  const wakeRx = buildWakeRegex(wakePhrase);

  // Fast stop-speaking voice command
  if (/\b(jarvis\s+stop|stop\s+speaking|be\s+quiet|silence\s+jarvis)\b/i.test(clean)) {
    stopSpeaking();
    addRollingEntry({ text: clean, role: 'user', triggered: true });
    return { triggered: true, action: 'stopped_speaking', text: clean };
  }

  const matchedWake = wakeRx.test(clean);
  const inFollowUp = Date.now() < state.followUpUntil;

  if (!matchedWake && !inFollowUp) {
    const entry = addRollingEntry({ text: clean, role: 'ambient', triggered: false });
    return { triggered: false, entry };
  }

  // Wake word triggered (or active follow-up window)!
  state.lastWakeAt = new Date().toISOString();
  const priorAmbient = getRollingTranscript().filter((e) => e.role === 'ambient');
  addRollingEntry({ text: clean, role: 'user', triggered: true });

  const trailingText = matchedWake ? stripWakePhrase(clean, wakePhrase) : clean;

  // Bare wake word ("Jarvis" / "Hey Jarvis") with no prior ambient context -> instant crisp ack
  if (!trailingText && priorAmbient.length === 0) {
    const ackReply = 'Yes, sir? How may I assist?';
    addRollingEntry({ text: ackReply, role: 'jarvis', triggered: true });
    const ackResult = {
      reply: ackReply,
      provider: 'system',
      model: 'wake-ack',
      latencyMs: 0,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [],
    };
    if (callbacks.onExchange) {
      callbacks.onExchange(clean, ackResult, 'wake_voice');
    }
    const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 12));
    state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;

    if (speak && settings.wakeHeadlessSpeak !== false) {
      try {
        const audio = await ttsService.synthesizeSpeech(ackReply);
        await playAudioBufferHeadless(audio);
      } catch (err) {
        console.warn('[WakeWord] TTS ack failed:', err.message);
      }
    }
    return { triggered: true, reply: ackReply, usedAmbientCount: 0, ackOnly: true };
  }

  state.status = 'thinking';
  emitStatus();

  try {
    const history = callbacks.getChatHistory
      ? callbacks
          .getChatHistory()
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }))
      : [];

    let userTurnContent = clean;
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

      userTurnContent = `[Rolling Ambient Conversation Context — spoken right before the user addressed you]\n${ambientBlock}\n\n[Direct Wake Utterance]\n${clean}\n\n[Instruction: The user just jumped into this ongoing conversation and called your name. Use the rolling ambient conversation context above to answer directly, accurately, and concisely for spoken playback.]`;
    } else {
      userTurnContent = `${clean}\n\n[Instruction: Keep your response natural and concise for spoken voice playback unless detailed output is explicitly requested.]`;
    }

    const result = await llmService.chat({
      messages: [...history, { role: 'user', content: userTurnContent }],
      source: 'wake_voice',
    });

    addRollingEntry({ text: result.reply, role: 'jarvis', triggered: true });
    if (callbacks.onExchange) {
      callbacks.onExchange(clean, result, 'wake_voice');
    }

    const followSec = Math.max(0, Number(settings.wakeFollowUpSeconds ?? 12));
    state.followUpUntil = followSec > 0 ? Date.now() + followSec * 1000 : 0;

    if (speak && settings.wakeHeadlessSpeak !== false) {
      try {
        const audio = await ttsService.synthesizeSpeech(result.reply);
        await playAudioBufferHeadless(audio);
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

function processPcmChunk(chunk) {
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
