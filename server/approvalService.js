import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { broadcastEvent } from './events.js';

const APPROVALS_FILE = path.join(DATA_DIR, 'approvals.json');
const VALID_MODES = new Set(['safe', 'strict', 'auto']);
const MAX_HISTORY = 50;
const APPROVAL_TIMEOUT_MS = 5 * 60 * 1000;

const DESTRUCTIVE_BASH_RX =
  /\b(rm\s+-rf|remove-item\b.*-recurse|del\s+\/f|format\b|shutdown\b|taskkill\b|git\s+push|git\s+reset\s+--hard|npm\s+publish)\b/i;

const DESTRUCTIVE_GIT_RX = /\b(push|reset\s+--hard|clean\s+-fd|branch\s+-D)\b/i;

const STRICT_TOOLS = new Set([
  'jarvis__code_bash',
  'jarvis__code_write',
  'jarvis__code_edit',
  'jarvis__code_git',
  'jarvis__app_close',
]);

let store = null;
const pendingMap = new Map();

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${APPROVALS_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, APPROVALS_FILE);
  } catch (err) {
    console.warn('[Approvals] Failed saving approvals.json:', err.message);
  }
}

function loadStore() {
  try {
    if (fs.existsSync(APPROVALS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(APPROVALS_FILE, 'utf8'));
      const mode = VALID_MODES.has(parsed?.mode) ? parsed.mode : 'safe';
      const history = Array.isArray(parsed?.history) ? parsed.history.slice(0, MAX_HISTORY) : [];
      return { mode, history };
    }
  } catch (err) {
    console.warn('[Approvals] Failed loading approvals.json:', err.message);
  }
  const fresh = { mode: 'safe', history: [] };
  store = fresh;
  saveStore();
  return fresh;
}

store = loadStore();

export function getApprovalState() {
  const pending = Array.from(pendingMap.values()).map((entry) => entry.record);
  return {
    mode: store.mode,
    pending,
    history: store.history,
  };
}

export function setApprovalMode(mode) {
  const clean = String(mode || '').trim().toLowerCase();
  if (!VALID_MODES.has(clean)) {
    throw new Error(`Invalid approval mode "${mode}". Allowed: safe, strict, auto`);
  }
  store.mode = clean;
  saveStore();
  const snapshot = getApprovalState();
  broadcastEvent('approvals_updated', snapshot);
  return snapshot;
}

export function requiresApproval(toolName, args = {}) {
  const mode = store.mode || 'safe';
  if (mode === 'auto') return false;

  if (mode === 'strict') {
    return STRICT_TOOLS.has(toolName);
  }

  // 'safe' mode: checkpoint destructive shell or git actions
  if (toolName === 'jarvis__code_bash') {
    const cmd = String(args?.command || args?.cmd || '');
    return DESTRUCTIVE_BASH_RX.test(cmd);
  }
  if (toolName === 'jarvis__code_git') {
    const sub = String(args?.command || args?.subcommand || args?.args || '');
    return DESTRUCTIVE_GIT_RX.test(sub);
  }
  return false;
}

export function requestApproval({ agentId, agentName, toolName, summary = '', args = {} }) {
  const id = `appr-${crypto.randomUUID().slice(0, 8)}`;
  const argsPreview = JSON.stringify(args || {}).slice(0, 360);
  const record = {
    id,
    agentId: agentId || 'agent',
    agentName: agentName || 'Agent',
    toolName,
    summary: String(summary || args?.command || args?.filePath || toolName).slice(0, 220),
    argsPreview,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingMap.has(id)) {
        resolveApproval(id, false, 'Timed out after 5 minutes without user response');
      }
    }, APPROVAL_TIMEOUT_MS);

    pendingMap.set(id, { record, resolve, timer });
    broadcastEvent('approvals_updated', getApprovalState());
    import('./proactiveSpeech.js')
      .then(({ speakProactively }) =>
        speakProactively(
          `Sir, ${record.agentName} needs your approval to run ${record.toolName}.`,
          {
            reason: 'approval_required',
            askFollowUp: false,
            recordInChat: false,
          }
        )
      )
      .catch(() => {});
  });
}

export function resolveApproval(id, approved, note = '') {
  const entry = pendingMap.get(id);
  if (!entry) {
    throw new Error(`Approval request not found or already resolved: ${id}`);
  }
  pendingMap.delete(id);
  clearTimeout(entry.timer);

  const decision = Boolean(approved);
  const completed = {
    ...entry.record,
    status: decision ? 'approved' : 'denied',
    note: String(note || '').trim(),
    resolvedAt: new Date().toISOString(),
  };

  store.history.unshift(completed);
  if (store.history.length > MAX_HISTORY) {
    store.history = store.history.slice(0, MAX_HISTORY);
  }
  saveStore();

  const snapshot = getApprovalState();
  broadcastEvent('approvals_updated', snapshot);

  entry.resolve({
    approved: decision,
    reason: completed.note || (decision ? 'Approved by user' : 'Denied by user via Approval Inbox'),
  });

  return snapshot;
}
