import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT_DIR } from './config.js';

const VENV_PYTHON = path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe');
const WORKER_SCRIPT = path.join(ROOT_DIR, 'server', 'localSttWorker.py');

let workerProc = null;
let ready = false;
let shuttingDown = false;
let restartTimer = null;
let stdoutCarry = '';
let lastLatencyMs = null;
let lastError = null;
let readyWaiters = [];

const pending = new Map();

function rejectAllPending(reason) {
  for (const [id, entry] of pending.entries()) {
    clearTimeout(entry.timer);
    entry.reject(new Error(reason));
    pending.delete(id);
  }
}

function handleWorkerLine(line) {
  const clean = line.trim();
  if (!clean) return;
  let msg;
  try {
    msg = JSON.parse(clean);
  } catch {
    return;
  }

  if (msg.event === 'ready') {
    ready = true;
    lastError = null;
    console.log(
      `[LocalSTT] Ready (faster-whisper ${msg.model} + ${msg.vad}, loaded in ${msg.loadMs}ms)`
    );
    for (const resolve of readyWaiters) resolve(true);
    readyWaiters = [];
    return;
  }

  if (msg.id && pending.has(msg.id)) {
    const entry = pending.get(msg.id);
    pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (msg.ok) {
      if (typeof msg.latencyMs === 'number') lastLatencyMs = msg.latencyMs;
      entry.resolve(msg);
    } else {
      entry.reject(new Error(msg.error || 'Local STT worker error'));
    }
  }
}

function spawnWorker() {
  if (shuttingDown) return;
  if (!fs.existsSync(VENV_PYTHON) || !fs.existsSync(WORKER_SCRIPT)) {
    lastError = 'Local STT .venv or worker script missing';
    console.warn(`[LocalSTT] ${lastError}; falling back to Gemini STT.`);
    return;
  }

  ready = false;
  stdoutCarry = '';

  const proc = spawn(VENV_PYTHON, [WORKER_SCRIPT], {
    cwd: ROOT_DIR,
    windowsHide: true,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  workerProc = proc;

  proc.stdout.on('data', (chunk) => {
    stdoutCarry += chunk.toString('utf8');
    let nl;
    while ((nl = stdoutCarry.indexOf('\n')) !== -1) {
      const line = stdoutCarry.slice(0, nl);
      stdoutCarry = stdoutCarry.slice(nl + 1);
      handleWorkerLine(line);
    }
  });

  proc.stderr.on('data', (chunk) => {
    const txt = chunk.toString('utf8').trim();
    if (txt && !txt.includes('UserWarning')) {
      lastError = txt.slice(-240);
    }
  });

  proc.on('error', (err) => {
    lastError = err.message;
    ready = false;
    rejectAllPending(err.message);
  });

  proc.on('close', (code) => {
    if (workerProc === proc) workerProc = null;
    ready = false;
    rejectAllPending(`Local STT worker exited (code ${code})`);
    if (!shuttingDown) {
      console.warn(`[LocalSTT] Worker exited (code ${code}); restarting in 2s...`);
      if (!restartTimer) {
        restartTimer = setTimeout(() => {
          restartTimer = null;
          spawnWorker();
        }, 2000);
      }
    }
  });
}

function sendCommand(payload, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    if (!workerProc || !ready || !workerProc.stdin?.writable) {
      reject(new Error('Local STT worker not ready'));
      return;
    }
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error('Local STT request timed out'));
      }
    }, timeoutMs);

    pending.set(id, { resolve, reject, timer });
    try {
      workerProc.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      reject(err);
    }
  });
}

export function init() {
  shuttingDown = false;
  if (!workerProc) {
    spawnWorker();
  }
}

export function shutdown() {
  shuttingDown = true;
  ready = false;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  rejectAllPending('Shutting down');
  if (workerProc) {
    try {
      workerProc.kill('SIGTERM');
    } catch {}
    workerProc = null;
  }
}

export function getStatus() {
  return {
    engine: 'faster-whisper',
    model: 'tiny.en',
    vad: 'webrtcvad',
    ready,
    lastLatencyMs,
    lastError,
  };
}

export async function transcribePcm16k(pcmBuffer) {
  if (!pcmBuffer || pcmBuffer.length === 0) {
    return { transcript: '', engine: 'faster-whisper', latencyMs: 0 };
  }
  const res = await sendCommand({
    cmd: 'transcribe_pcm',
    audio_b64: pcmBuffer.toString('base64'),
  });
  return {
    transcript: res.transcript || '',
    engine: 'faster-whisper',
    latencyMs: res.latencyMs ?? null,
    speechRatio: res.speechRatio ?? null,
  };
}

export async function transcribeAudioBase64(audioBase64, mimeType = 'audio/webm') {
  const cleanBase64 = String(audioBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const mime = String(mimeType || 'audio/webm').toLowerCase();
  let ext = '.webm';
  if (mime.includes('wav')) ext = '.wav';
  else if (mime.includes('ogg')) ext = '.ogg';
  else if (mime.includes('mp4') || mime.includes('m4a')) ext = '.mp4';
  else if (mime.includes('mp3') || mime.includes('mpeg')) ext = '.mp3';

  const tmpPath = path.join(os.tmpdir(), `jarvis-stt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`);
  fs.writeFileSync(tmpPath, Buffer.from(cleanBase64, 'base64'));
  try {
    const res = await sendCommand({ cmd: 'transcribe_file', path: tmpPath });
    return {
      transcript: res.transcript || '',
      engine: 'faster-whisper',
      latencyMs: res.latencyMs ?? null,
    };
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}
