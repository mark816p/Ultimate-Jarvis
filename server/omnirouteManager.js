import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { ENV } from './config.js';
import { broadcastEvent } from './events.js';

const DEFAULT_OMNIROUTE_BIN = path.join(
  process.env.APPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Roaming'),
  'npm',
  'node_modules',
  'omniroute',
  'bin',
  'omniroute.mjs'
);

let state = {
  status: 'stopped', // 'stopped' | 'starting' | 'running' | 'error'
  port: ENV.OMNIROUTE_PORT,
  startedByUs: false,
  pid: null,
  lastError: null,
};

let childProcess = null;
let pollTimer = null;

/**
 * Probe TCP loopback port with short timeout.
 */
export function checkTcpPort(port, timeoutMs = 250) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, '127.0.0.1');
  });
}

function updateState(patch) {
  state = { ...state, ...patch };
  broadcastEvent('omniroute_status', getStatus());
}

export function getStatus() {
  return { ...state };
}

/**
 * Refresh live OmniRoute reachability status on demand.
 */
export async function refreshStatus() {
  const open = await checkTcpPort(state.port, 250);
  if (open && state.status !== 'running') {
    if (state.status === 'starting') {
      // Wait for health endpoint during startup warm-up
      try {
        const h = await fetch(`http://127.0.0.1:${state.port}/api/monitoring/health`, {
          signal: AbortSignal.timeout(1000),
        });
        if (h.ok) {
          updateState({ status: 'running', lastError: null });
        }
      } catch {}
    } else {
      updateState({ status: 'running', lastError: null });
    }
  } else if (!open && state.status === 'running') {
    updateState({ status: childProcess ? 'starting' : 'stopped' });
  }
  return getStatus();
}

/**
 * Ensure OmniRoute is running; if not already listening, spawn it and track ownership.
 */
export async function ensureOmniroute() {
  const port = ENV.OMNIROUTE_PORT;
  const alreadyOpen = await checkTcpPort(port, 300);

  if (alreadyOpen) {
    console.log(`[OmniRoute] Already running on port ${port} — attached (will not stop on exit)`);
    updateState({ status: 'running', startedByUs: false, pid: null, lastError: null });
    return getStatus();
  }

  console.log(`[OmniRoute] Not detected on port ${port}. Launching OmniRoute...`);

  try {
    const hasMjs = fs.existsSync(DEFAULT_OMNIROUTE_BIN);
    if (hasMjs) {
      childProcess = spawn(process.execPath, [DEFAULT_OMNIROUTE_BIN, 'serve', '--no-open'], {
        env: { ...process.env, PORT: String(port) },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else {
      childProcess = spawn('omniroute', ['serve', '--no-open'], {
        env: { ...process.env, PORT: String(port) },
        shell: true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }

    updateState({
      status: 'starting',
      startedByUs: true,
      pid: childProcess.pid || null,
      lastError: null,
    });

    childProcess.stdout?.on('data', (chunk) => {
      const line = chunk.toString().trim();
      if (line && /ready|listening|started/i.test(line)) {
        console.log(`[OmniRoute] ${line.split('\n')[0]}`);
      }
    });

    childProcess.stderr?.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text && /error|EADDRINUSE/i.test(text)) {
        console.warn(`[OmniRoute stderr] ${text.slice(0, 240)}`);
      }
    });

    childProcess.on('exit', (code) => {
      if (state.startedByUs) {
        console.log(`[OmniRoute] Child process exited (code ${code})`);
        childProcess = null;
        if (state.status !== 'stopped') {
          updateState({ status: 'stopped', pid: null });
        }
      }
    });

    // Non-blocking background poll up to 45s until /api/monitoring/health responds 200
    const startedAt = Date.now();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      const open = await checkTcpPort(port, 250);
      if (open) {
        try {
          const healthRes = await fetch(`http://127.0.0.1:${port}/api/monitoring/health`, {
            signal: AbortSignal.timeout(1500),
          });
          if (healthRes.ok) {
            clearInterval(pollTimer);
            pollTimer = null;
            console.log(`[OmniRoute] Healthy & ready on port ${port} (started by JARVIS, PID ${state.pid})`);
            updateState({ status: 'running', lastError: null });
            return;
          }
        } catch {}
      }
      if (Date.now() - startedAt > 45000) {
        clearInterval(pollTimer);
        pollTimer = null;
        if (state.status === 'starting') {
          console.warn('[OmniRoute] Timed out waiting 45s for health readiness.');
          updateState({
            status: 'error',
            lastError: 'Timed out waiting for OmniRoute on port ' + port,
          });
        }
      }
    }, 700);
  } catch (err) {
    console.error('[OmniRoute] Failed to spawn:', err.message);
    updateState({ status: 'error', startedByUs: false, pid: null, lastError: err.message });
  }

  return getStatus();
}

/**
 * Stop OmniRoute ONLY if this JARVIS instance started it.
 */
export function shutdownOmniroute() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  if (!state.startedByUs) {
    console.log('[OmniRoute] Left external OmniRoute running');
    return;
  }

  const pid = state.pid || childProcess?.pid;
  if (!pid) {
    console.log('[OmniRoute] No child PID to stop');
    return;
  }

  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      childProcess?.kill('SIGTERM');
    }
    console.log(`[OmniRoute] Stopped OmniRoute (started by JARVIS, PID ${pid})`);
  } catch (err) {
    try {
      childProcess?.kill('SIGKILL');
    } catch {}
    console.log(`[OmniRoute] Cleanup attempt completed (${err.message})`);
  } finally {
    childProcess = null;
    updateState({ status: 'stopped', startedByUs: false, pid: null });
  }
}
