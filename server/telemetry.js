import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { DATA_DIR } from './config.js';

const STATS_FILE = path.join(DATA_DIR, 'stats.json');

const DEFAULT_STATS = {
  totalRequests: 0,
  voiceRequests: 0,
  chatRequests: 0,
  scheduledRuns: 0,
  ttsRequests: 0,
  totalTokens: 0,
  totalLatencyMs: 0,
  byProvider: {
    gemini: { requests: 0, tokens: 0, latencyMs: 0 },
    opencode: { requests: 0, tokens: 0, latencyMs: 0 },
  },
  byModel: {},
  hourlyBuckets: {}, // 'YYYY-MM-DDTHH': { requests, tokens }
  recentLogs: [],
};

let stats = loadStats();

function loadStats() {
  try {
    if (fs.existsSync(STATS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
      return {
        ...DEFAULT_STATS,
        ...parsed,
        byProvider: { ...DEFAULT_STATS.byProvider, ...(parsed.byProvider || {}) },
        byModel: parsed.byModel || {},
        hourlyBuckets: parsed.hourlyBuckets || {},
        recentLogs: Array.isArray(parsed.recentLogs) ? parsed.recentLogs : [],
      };
    }
  } catch (err) {
    console.warn('[Telemetry] Failed reading stats.json:', err.message);
  }
  return structuredClone(DEFAULT_STATS);
}

function persistStats() {
  try {
    fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Telemetry] Failed saving stats.json:', err.message);
  }
}

// --- Live Host Metrics (CPU, RAM, Network KB/s) ---

let prevCpuInfo = sampleCpuTimes();
let currentCpuPct = 12;
let currentNetKbps = 0;
let prevNetBytes = null;
let prevNetTime = Date.now();
const liveHistory = [];

function sampleCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) {
      total += cpu.times[type];
    }
    idle += cpu.times.idle;
  }
  return { idle, total };
}

function updateCpuAndRam() {
  const next = sampleCpuTimes();
  const idleDiff = next.idle - prevCpuInfo.idle;
  const totalDiff = next.total - prevCpuInfo.total;
  prevCpuInfo = next;

  if (totalDiff > 0) {
    const usage = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
    currentCpuPct = Math.max(0, Math.min(100, usage));
  }

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;

  liveHistory.push({
    ts: Date.now(),
    cpu: currentCpuPct,
    ram: ramPct,
    netKbps: currentNetKbps,
  });
  if (liveHistory.length > 30) liveHistory.shift();
}

function pollNetworkBytes() {
  if (process.platform !== 'win32') return;
  exec(
    'powershell -NoProfile -Command "((Get-NetAdapterStatistics | Measure-Object -Property ReceivedBytes,SentBytes -Sum).Sum | Measure-Object -Sum).Sum"',
    { timeout: 2500, windowsHide: true },
    (err, stdout) => {
      if (err || !stdout) return;
      try {
        const totalBytes = Number(stdout.trim());
        if (!Number.isFinite(totalBytes) || totalBytes <= 0) return;
        const now = Date.now();
        if (prevNetBytes !== null && now > prevNetTime && totalBytes >= prevNetBytes) {
          const dtSec = (now - prevNetTime) / 1000;
          const kbPerSec = (totalBytes - prevNetBytes) / 1024 / dtSec;
          currentNetKbps = Number(kbPerSec.toFixed(1));
        }
        prevNetBytes = totalBytes;
        prevNetTime = now;
      } catch {}
    }
  );
}

// Start non-blocking samplers
updateCpuAndRam();
pollNetworkBytes();
const cpuTimer = setInterval(updateCpuAndRam, 2000);
const netTimer = setInterval(pollNetworkBytes, 3000);
cpuTimer.unref();
netTimer.unref();

export function getLiveSystemMetrics() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;
  return {
    cpu: currentCpuPct,
    ram: ramPct,
    netKbps: currentNetKbps,
    uptimeSec: Math.round(process.uptime()),
    hostname: os.hostname(),
    history: [...liveHistory],
  };
}

export function recordRequest({ provider, model, source = 'chat', tokens = 0, latencyMs = 0, status = 'ok' }) {
  stats.totalRequests += 1;
  if (source === 'voice' || source === 'wake_voice') stats.voiceRequests += 1;
  else if (source === 'scheduler') stats.scheduledRuns += 1;
  else stats.chatRequests += 1;

  stats.totalTokens += tokens;
  stats.totalLatencyMs += latencyMs;

  if (!stats.byProvider[provider]) {
    stats.byProvider[provider] = { requests: 0, tokens: 0, latencyMs: 0 };
  }
  stats.byProvider[provider].requests += 1;
  stats.byProvider[provider].tokens += tokens;
  stats.byProvider[provider].latencyMs += latencyMs;

  const modelKey = `${provider}:${model}`;
  if (!stats.byModel[modelKey]) {
    stats.byModel[modelKey] = { provider, model, requests: 0, tokens: 0, totalLatencyMs: 0 };
  }
  stats.byModel[modelKey].requests += 1;
  stats.byModel[modelKey].tokens += tokens;
  stats.byModel[modelKey].totalLatencyMs += latencyMs;

  const now = new Date();
  const bucketKey = now.toISOString().slice(0, 13);
  if (!stats.hourlyBuckets[bucketKey]) {
    stats.hourlyBuckets[bucketKey] = { requests: 0, tokens: 0 };
  }
  stats.hourlyBuckets[bucketKey].requests += 1;
  stats.hourlyBuckets[bucketKey].tokens += tokens;

  // Prune old buckets (> 48h)
  const keys = Object.keys(stats.hourlyBuckets).sort();
  if (keys.length > 48) {
    for (const k of keys.slice(0, keys.length - 48)) {
      delete stats.hourlyBuckets[k];
    }
  }

  stats.recentLogs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now.toISOString(),
    provider,
    model,
    source,
    tokens,
    latencyMs,
    status,
  });
  if (stats.recentLogs.length > 50) {
    stats.recentLogs.length = 50;
  }

  persistStats();
}

export function recordTtsCall() {
  stats.ttsRequests += 1;
  persistStats();
}

export function getFullStats() {
  const avgLatencyMs =
    stats.totalRequests > 0 ? Math.round(stats.totalLatencyMs / stats.totalRequests) : 0;

  // Build 24-hour continuous timeline
  const now = new Date();
  const timeline = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 3600 * 1000);
    const key = d.toISOString().slice(0, 13);
    const bucket = stats.hourlyBuckets[key] || { requests: 0, tokens: 0 };
    timeline.push({
      hour: d.getHours().toString().padStart(2, '0') + ':00',
      key,
      requests: bucket.requests,
      tokens: bucket.tokens,
    });
  }

  const models = Object.values(stats.byModel)
    .map((m) => ({
      ...m,
      avgLatencyMs: m.requests > 0 ? Math.round(m.totalLatencyMs / m.requests) : 0,
    }))
    .sort((a, b) => b.requests - a.requests);

  return {
    ...stats,
    avgLatencyMs,
    models,
    timeline,
    system: getLiveSystemMetrics(),
  };
}
