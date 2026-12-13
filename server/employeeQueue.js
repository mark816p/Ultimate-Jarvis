import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { broadcastEvent } from './events.js';

const QUEUE_FILE = path.join(DATA_DIR, 'team-queue.json');
const MAX_QUEUE_ITEMS = 120;

let store = null;
let runnerFn = null;
const activeTargets = new Set();

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (store.items.length > MAX_QUEUE_ITEMS) {
      store.items = store.items.slice(-MAX_QUEUE_ITEMS);
    }
    const tmpPath = `${QUEUE_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, QUEUE_FILE);
  } catch (err) {
    console.warn('[TeamQueue] Failed saving team-queue.json:', err.message);
  }
}

function loadStore() {
  try {
    if (fs.existsSync(QUEUE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'));
      const paused = Boolean(parsed?.paused);
      const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
      // Crash recovery: any item left "running" on prior shutdown becomes "interrupted"
      let recovered = false;
      const items = rawItems.map((item) => {
        if (item.status === 'running') {
          recovered = true;
          return {
            ...item,
            status: 'interrupted',
            error: 'Interrupted by server restart — click Retry/Resume to re-run',
          };
        }
        return item;
      });
      const loaded = { paused, items };
      if (recovered) {
        store = loaded;
        saveStore();
      }
      return loaded;
    }
  } catch (err) {
    console.warn('[TeamQueue] Failed loading team-queue.json:', err.message);
  }
  const fresh = { paused: false, items: [] };
  store = fresh;
  saveStore();
  return fresh;
}

store = loadStore();

export function getQueueState() {
  return {
    paused: Boolean(store.paused),
    items: store.items,
  };
}

function emitQueue() {
  broadcastEvent('team_queue_updated', getQueueState());
}

async function pumpQueue() {
  if (store.paused || typeof runnerFn !== 'function') return;

  // Pick oldest queued item for each target not currently running (per-target FIFO)
  const candidatesByTarget = new Map();
  for (const item of store.items) {
    if (item.status !== 'queued') continue;
    const targetKey = `${item.targetType}:${item.targetId}`;
    if (activeTargets.has(targetKey) || candidatesByTarget.has(targetKey)) continue;
    candidatesByTarget.set(targetKey, item);
  }

  for (const [targetKey, item] of candidatesByTarget.entries()) {
    activeTargets.add(targetKey);
    item.status = 'running';
    item.startedAt = new Date().toISOString();
    item.error = null;
    saveStore();
    emitQueue();

    (async () => {
      try {
        const res = await runnerFn(item);
        item.status = 'done';
        item.completedAt = new Date().toISOString();
        item.resultPreview = String(res?.reply || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      } catch (err) {
        item.status = 'failed';
        item.completedAt = new Date().toISOString();
        item.error = err?.message || 'Queued task failed';
      } finally {
        activeTargets.delete(targetKey);
        saveStore();
        emitQueue();
        setTimeout(() => pumpQueue().catch(() => {}), 50);
      }
    })();
  }
}

export function initQueueProcessor(runFn) {
  runnerFn = runFn;
  if (!store.paused) {
    pumpQueue().catch(() => {});
  }
}

export function enqueueTask({ targetType = 'employee', targetId, message, title = '' }) {
  const cleanMsg = String(message || '').trim();
  if (!targetId || !cleanMsg) {
    throw new Error('targetId and message are required to enqueue a task');
  }

  const cleanType = targetType === 'channel' ? 'channel' : 'employee';
  const item = {
    id: `q-${crypto.randomUUID().slice(0, 8)}`,
    targetType: cleanType,
    targetId: String(targetId).trim(),
    title: String(title || cleanMsg.replace(/\s+/g, ' ').slice(0, 64)).trim(),
    message: cleanMsg,
    status: 'queued',
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    error: null,
    resultPreview: '',
  };

  store.items.push(item);
  saveStore();
  emitQueue();
  pumpQueue().catch(() => {});
  return { item, queue: getQueueState() };
}

export function pauseQueue() {
  store.paused = true;
  saveStore();
  emitQueue();
  return getQueueState();
}

export function resumeQueue() {
  store.paused = false;
  saveStore();
  emitQueue();
  pumpQueue().catch(() => {});
  return getQueueState();
}

export function cancelTask(id) {
  const item = store.items.find((i) => i.id === id);
  if (!item) throw new Error(`Queued task not found: ${id}`);
  if (item.status === 'queued' || item.status === 'interrupted') {
    item.status = 'cancelled';
    item.completedAt = new Date().toISOString();
    saveStore();
    emitQueue();
  }
  return getQueueState();
}

export function retryTask(id) {
  const item = store.items.find((i) => i.id === id);
  if (!item) throw new Error(`Queued task not found: ${id}`);
  if (['failed', 'interrupted', 'cancelled'].includes(item.status)) {
    item.status = 'queued';
    item.startedAt = null;
    item.completedAt = null;
    item.error = null;
    saveStore();
    emitQueue();
    pumpQueue().catch(() => {});
  }
  return getQueueState();
}

export function clearCompleted() {
  store.items = store.items.filter((i) => !['done', 'cancelled', 'failed'].includes(i.status));
  saveStore();
  emitQueue();
  return getQueueState();
}
