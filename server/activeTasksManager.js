import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { broadcastEvent } from './events.js';

const tasks = new Map();
const MAX_LOGS = 250;
const MAX_HISTORY = 50;

function serializeTask(t) {
  return {
    id: t.id,
    title: t.title,
    type: t.type,
    status: t.status,
    model: t.model,
    cwd: t.cwd,
    startedAt: t.startedAt,
    finishedAt: t.finishedAt,
    durationMs: t.durationMs,
    logs: [...t.logs],
    result: t.result,
    error: t.error,
    pid: t.pid,
  };
}

function pruneOldFinished() {
  if (tasks.size <= MAX_HISTORY) return;
  const finished = [...tasks.values()]
    .filter((t) => t.status !== 'running')
    .sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || ''));
  for (const old of finished) {
    if (tasks.size <= MAX_HISTORY) break;
    tasks.delete(old.id);
  }
}

export function createTask({ title, type = 'ai', model = null, cwd = null }) {
  const id = crypto.randomUUID();
  const task = {
    id,
    title: String(title || 'Background Task').slice(0, 140),
    type,
    status: 'running',
    model,
    cwd,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    logs: [],
    result: null,
    error: null,
    pid: null,
    _abortController: new AbortController(),
    _startedMs: Date.now(),
  };
  tasks.set(id, task);
  pruneOldFinished();
  broadcastEvent('active_task_updated', serializeTask(task));
  return task;
}

export function getAbortSignal(id) {
  return tasks.get(id)?._abortController?.signal;
}

export function attachProcess(id, pid) {
  const task = tasks.get(id);
  if (!task) return;
  task.pid = pid || null;
  broadcastEvent('active_task_updated', serializeTask(task));
}

export function appendLog(id, line) {
  const task = tasks.get(id);
  if (!task || !line) return;
  const lines = String(line)
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  for (const l of lines) {
    task.logs.push(l);
    if (task.logs.length > MAX_LOGS) task.logs.shift();
  }
  if (lines.length > 0) {
    broadcastEvent('active_task_log', { id, lines, logsCount: task.logs.length });
  }
}

export function completeTask(id, result = '') {
  const task = tasks.get(id);
  if (!task || task.status === 'cancelled') return null;
  task.status = 'completed';
  task.finishedAt = new Date().toISOString();
  task.durationMs = Date.now() - task._startedMs;
  task.result = String(result || '');
  task.pid = null;
  broadcastEvent('active_task_updated', serializeTask(task));
  return serializeTask(task);
}

export function failTask(id, error) {
  const task = tasks.get(id);
  if (!task || task.status === 'cancelled') return null;
  task.status = 'failed';
  task.finishedAt = new Date().toISOString();
  task.durationMs = Date.now() - task._startedMs;
  task.error = String(error?.message || error || 'Unknown error');
  task.pid = null;
  broadcastEvent('active_task_updated', serializeTask(task));
  return serializeTask(task);
}

export function cancelTask(id) {
  const task = tasks.get(id);
  if (!task) throw new Error('Active task not found');
  if (task.status !== 'running') return serializeTask(task);

  task.status = 'cancelled';
  task.finishedAt = new Date().toISOString();
  task.durationMs = Date.now() - task._startedMs;
  try {
    task._abortController.abort();
  } catch {}

  if (task.pid) {
    try {
      if (process.platform === 'win32') {
        execSync(`taskkill /pid ${task.pid} /T /F`, { stdio: 'ignore' });
      } else {
        process.kill(task.pid, 'SIGTERM');
      }
    } catch {}
    task.pid = null;
  }

  task.logs.push('[System] Task cancelled by user.');
  broadcastEvent('active_task_updated', serializeTask(task));
  return serializeTask(task);
}

export function listTasks() {
  return [...tasks.values()]
    .map(serializeTask)
    .sort((a, b) => {
      if (a.status === 'running' && b.status !== 'running') return -1;
      if (a.status !== 'running' && b.status === 'running') return 1;
      return b.startedAt.localeCompare(a.startedAt);
    });
}

export function getTask(id) {
  const task = tasks.get(id);
  return task ? serializeTask(task) : null;
}

export function clearFinished() {
  for (const [id, task] of tasks.entries()) {
    if (task.status !== 'running') {
      tasks.delete(id);
    }
  }
  broadcastEvent('active_task_updated', { cleared: true });
  return listTasks();
}

export function cancelAllRunning() {
  for (const task of tasks.values()) {
    if (task.status === 'running') {
      try {
        cancelTask(task.id);
      } catch {}
    }
  }
}
