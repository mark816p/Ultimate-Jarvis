import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import * as llmService from './llmService.js';
import * as obsidianMemory from './obsidianMemory.js';
import { broadcastEvent } from './events.js';

const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');

function loadStore() {
  try {
    if (fs.existsSync(TASKS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf8'));
      return {
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      };
    }
  } catch (err) {
    console.warn('[Scheduler] Failed reading tasks.json:', err.message);
  }
  return { tasks: [], schedules: [] };
}

let store = loadStore();

function saveStore() {
  fs.writeFileSync(TASKS_FILE, JSON.stringify(store, null, 2), 'utf8');
  try {
    obsidianMemory.syncTasksToVault(store.tasks, store.schedules);
  } catch (err) {
    console.warn('[Scheduler] Failed syncing tasks to Obsidian:', err.message);
  }
}

// Initial sync to Obsidian vault
try {
  obsidianMemory.syncTasksToVault(store.tasks, store.schedules);
} catch {}

// --- Tasks CRUD ---

export function listTasks() {
  return [...store.tasks];
}

export function createTask({ title, description = '', priority = 'medium', dueDate = null, tags = [] }) {
  if (!title || !String(title).trim()) throw new Error('Task title is required');
  const task = {
    id: crypto.randomUUID(),
    title: String(title).trim(),
    description: String(description || '').trim(),
    priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
    status: 'pending',
    dueDate: dueDate || null,
    tags: Array.isArray(tags) ? tags : [],
    createdAt: new Date().toISOString(),
    completedAt: null,
  };
  store.tasks.unshift(task);
  saveStore();
  return task;
}

export function updateTask(id, patch) {
  const idx = store.tasks.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error('Task not found');
  const prev = store.tasks[idx];
  const nextStatus = patch.status ?? prev.status;
  const completedAt =
    nextStatus === 'done' && prev.status !== 'done'
      ? new Date().toISOString()
      : nextStatus !== 'done'
      ? null
      : prev.completedAt;

  store.tasks[idx] = {
    ...prev,
    ...patch,
    id: prev.id,
    status: nextStatus,
    completedAt,
  };
  saveStore();
  return store.tasks[idx];
}

export function deleteTask(id) {
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => t.id !== id);
  if (store.tasks.length === before) throw new Error('Task not found');
  saveStore();
  return { ok: true };
}

// --- Scheduled Tasks CRUD & Execution ---

function computeNextRunAt(sched, fromMs = Date.now()) {
  if (!sched.enabled) return null;
  if (sched.scheduleType === 'interval') {
    const mins = Math.max(1, Number(sched.intervalMinutes || 60));
    return new Date(fromMs + mins * 60 * 1000).toISOString();
  }
  if (sched.scheduleType === 'daily') {
    const [hhStr, mmStr] = String(sched.dailyTime || '09:00').split(':');
    const hh = Number(hhStr) || 9;
    const mm = Number(mmStr) || 0;
    const candidate = new Date(fromMs);
    candidate.setHours(hh, mm, 0, 0);
    if (candidate.getTime() <= fromMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }
  if (sched.scheduleType === 'once') {
    if (!sched.runAt) return null;
    return new Date(sched.runAt).toISOString();
  }
  return null;
}

export function listSchedules() {
  return [...store.schedules];
}

export function createSchedule({
  name,
  prompt,
  scheduleType = 'interval',
  intervalMinutes = 60,
  dailyTime = '09:00',
  runAt = null,
  enabled = true,
  provider = 'auto',
}) {
  if (!name || !prompt) throw new Error('Schedule name and prompt are required');
  const sched = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    prompt: String(prompt).trim(),
    scheduleType: ['interval', 'daily', 'once'].includes(scheduleType) ? scheduleType : 'interval',
    intervalMinutes: Math.max(1, Number(intervalMinutes || 60)),
    dailyTime: String(dailyTime || '09:00'),
    runAt: runAt || null,
    enabled: Boolean(enabled),
    provider: ['auto', 'gemini', 'omniroute'].includes(provider) ? provider : 'auto',
    lastRunAt: null,
    nextRunAt: null,
    lastResult: null,
    history: [],
    createdAt: new Date().toISOString(),
  };
  sched.nextRunAt = computeNextRunAt(sched);
  store.schedules.unshift(sched);
  saveStore();
  return sched;
}

export function updateSchedule(id, patch) {
  const idx = store.schedules.findIndex((s) => s.id === id);
  if (idx === -1) throw new Error('Schedule not found');
  const updated = {
    ...store.schedules[idx],
    ...patch,
    id,
  };
  updated.nextRunAt = computeNextRunAt(updated);
  store.schedules[idx] = updated;
  saveStore();
  return updated;
}

export function deleteSchedule(id) {
  const before = store.schedules.length;
  store.schedules = store.schedules.filter((s) => s.id !== id);
  if (store.schedules.length === before) throw new Error('Schedule not found');
  saveStore();
  return { ok: true };
}

const runningIds = new Set();

export async function runScheduleNow(id) {
  const idx = store.schedules.findIndex((s) => s.id === id);
  if (idx === -1) throw new Error('Schedule not found');
  if (runningIds.has(id)) throw new Error('Schedule is already executing');

  const sched = store.schedules[idx];
  runningIds.add(id);

  try {
    const overrideProvider = sched.provider !== 'auto' ? sched.provider : null;
    const result = await llmService.chat({
      messages: [{ role: 'user', content: sched.prompt }],
      source: 'scheduler',
      overrideProvider,
    });

    const runEntry = {
      timestamp: new Date().toISOString(),
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
      output: result.reply,
      status: 'ok',
    };

    sched.lastRunAt = runEntry.timestamp;
    sched.lastResult = result.reply;
    sched.history = [runEntry, ...(sched.history || [])].slice(0, 15);
    if (sched.scheduleType === 'once') {
      sched.enabled = false;
      sched.nextRunAt = null;
    } else {
      sched.nextRunAt = computeNextRunAt(sched);
    }

    saveStore();
    obsidianMemory.appendDailyLog(
      `Scheduled Task: ${sched.name}`,
      `**Prompt**: ${sched.prompt}\n**Result (${result.model})**:\n${result.reply}`
    );

    broadcastEvent('schedule_ran', { schedule: sched, run: runEntry });
    return { schedule: sched, run: runEntry };
  } catch (err) {
    const errEntry = {
      timestamp: new Date().toISOString(),
      status: 'error',
      output: err.message,
    };
    sched.lastRunAt = errEntry.timestamp;
    sched.lastResult = `Error: ${err.message}`;
    sched.history = [errEntry, ...(sched.history || [])].slice(0, 15);
    if (sched.scheduleType === 'once') {
      sched.enabled = false;
      sched.nextRunAt = null;
    } else {
      sched.nextRunAt = computeNextRunAt(sched);
    }
    saveStore();
    broadcastEvent('schedule_ran', { schedule: sched, run: errEntry });
    throw err;
  } finally {
    runningIds.delete(id);
  }
}

export function startSchedulerLoop() {
  const timer = setInterval(async () => {
    const now = Date.now();
    for (const sched of store.schedules) {
      if (!sched.enabled || !sched.nextRunAt || runningIds.has(sched.id)) continue;
      if (now >= new Date(sched.nextRunAt).getTime()) {
        runScheduleNow(sched.id).catch((err) => {
          console.warn(`[Scheduler] Scheduled job "${sched.name}" failed:`, err.message);
        });
      }
    }
  }, 15000);
  timer.unref();
  return timer;
}
