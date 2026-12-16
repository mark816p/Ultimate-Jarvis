import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, CHAT_HISTORY_FILE, getSettings } from './config.js';
import { broadcastEvent } from './events.js';

const CONVERSATIONS_FILE = path.join(DATA_DIR, 'conversations.json');
const MAX_MESSAGES_PER_THREAD = 500;
const RECENT_CONTEXT_COUNT = 24;

let store = null;
let summarizing = false;
const syncListeners = new Set();

export function onConversationSync(fn) {
  if (typeof fn === 'function') syncListeners.add(fn);
}

function notifySyncListeners(reason, conv) {
  for (const fn of syncListeners) {
    try {
      fn(reason, conv);
    } catch {}
  }
}

function makeThread(title = 'Main Conversation', id = null) {
  const now = new Date().toISOString();
  return {
    id: id || crypto.randomUUID(),
    title,
    createdAt: now,
    updatedAt: now,
    summary: '',
    summarizedCount: 0,
    messages: [],
  };
}

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${CONVERSATIONS_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, CONVERSATIONS_FILE);
  } catch (err) {
    console.warn('[Conversations] Failed atomic save:', err.message);
  }
}

function mirrorActiveConversationToObsidian(conv) {
  try {
    const vaultRoot = getSettings().vaultPath;
    if (!vaultRoot) return;
    const memDir = path.join(vaultRoot, 'Memory');
    fs.mkdirSync(memDir, { recursive: true });
    const lines = [
      `# Active Persistent Conversation — ${conv.title}`,
      '',
      `_Thread ID: \`${conv.id}\` · Updated: ${conv.updatedAt}_`,
      '',
    ];
    if (conv.summary) {
      lines.push('## Earlier Summary', '', conv.summary, '');
    }
    lines.push('## Recent Turns', '');
    for (const m of conv.messages.slice(-20)) {
      const who = m.role === 'user' ? 'User' : 'J.A.R.V.I.S.';
      const t = m.timestamp ? new Date(m.timestamp).toLocaleTimeString('en-US', { hour12: false }) : '';
      lines.push(`- **[${t}] ${who}**: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, 320)}`);
    }
    lines.push('');
    fs.writeFileSync(path.join(memDir, 'Active-Conversation.md'), lines.join('\n'), 'utf8');
  } catch {}
}

function loadStore() {
  try {
    if (fs.existsSync(CONVERSATIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONVERSATIONS_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.conversations) && parsed.conversations.length > 0) {
        const activeExists = parsed.conversations.some((c) => c.id === parsed.activeId);
        return {
          activeId: activeExists ? parsed.activeId : parsed.conversations[0].id,
          conversations: parsed.conversations,
        };
      }
    }
  } catch (err) {
    console.warn('[Conversations] Failed loading conversations.json:', err.message);
  }

  // Migrate legacy chat-history.json into default persistent thread
  const mainThread = makeThread('Main Conversation', 'main');
  try {
    if (fs.existsSync(CHAT_HISTORY_FILE)) {
      const legacy = JSON.parse(fs.readFileSync(CHAT_HISTORY_FILE, 'utf8'));
      if (Array.isArray(legacy) && legacy.length > 0) {
        mainThread.messages = legacy.slice(-MAX_MESSAGES_PER_THREAD);
        mainThread.updatedAt = legacy[legacy.length - 1]?.timestamp || mainThread.updatedAt;
      }
    }
  } catch {}

  const initial = { activeId: mainThread.id, conversations: [mainThread] };
  store = initial;
  saveStore();
  return initial;
}

store = loadStore();

export function getActiveConversation() {
  let conv = store.conversations.find((c) => c.id === store.activeId);
  if (!conv) {
    if (store.conversations.length === 0) {
      conv = makeThread('Main Conversation', 'main');
      store.conversations.push(conv);
    } else {
      conv = store.conversations[0];
    }
    store.activeId = conv.id;
    saveStore();
  }
  return conv;
}

export function listConversations() {
  return store.conversations.map((c) => ({
    id: c.id,
    title: c.title,
    messageCount: c.messages.length,
    updatedAt: c.updatedAt,
    createdAt: c.createdAt,
    hasSummary: Boolean(c.summary),
  }));
}

export function createConversation(title) {
  const cleanTitle = String(title || '').trim() || `Conversation ${store.conversations.length + 1}`;
  const thread = makeThread(cleanTitle);
  store.conversations.unshift(thread);
  store.activeId = thread.id;
  saveStore();
  mirrorActiveConversationToObsidian(thread);
  notifySyncListeners('create', thread);
  broadcastEvent('chat_updated', { conversationId: thread.id, count: 0 });
  return thread;
}

export function switchConversation(id) {
  const found = store.conversations.find((c) => c.id === id);
  if (!found) throw new Error('Conversation not found');
  store.activeId = found.id;
  saveStore();
  mirrorActiveConversationToObsidian(found);
  notifySyncListeners('switch', found);
  broadcastEvent('chat_updated', { conversationId: found.id, count: found.messages.length });
  return found;
}

export function deleteConversation(id) {
  const idx = store.conversations.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('Conversation not found');
  store.conversations.splice(idx, 1);
  if (store.conversations.length === 0) {
    const fresh = makeThread('Main Conversation', 'main');
    store.conversations.push(fresh);
    store.activeId = fresh.id;
  } else if (store.activeId === id) {
    store.activeId = store.conversations[0].id;
  }
  saveStore();
  const active = getActiveConversation();
  mirrorActiveConversationToObsidian(active);
  notifySyncListeners('delete', active);
  broadcastEvent('chat_updated', { conversationId: active.id, count: active.messages.length });
  return active;
}

export function clearActiveConversation({ skipManagerSync = false } = {}) {
  const conv = getActiveConversation();
  conv.messages = [];
  conv.summary = '';
  conv.summarizedCount = 0;
  conv.updatedAt = new Date().toISOString();
  saveStore();
  mirrorActiveConversationToObsidian(conv);
  if (!skipManagerSync) {
    notifySyncListeners('clear', conv);
  }
  broadcastEvent('ui_action', { action: 'clear_chat' });
  broadcastEvent('chat_updated', { conversationId: conv.id, count: 0 });
  return conv;
}

export function appendExchange(userText, result, source = 'chat', { skipManagerSync = false } = {}) {
  const conv = getActiveConversation();
  const now = Date.now();
  const iso = new Date(now).toISOString();

  if (userText) {
    if (
      conv.messages.length === 0 &&
      (conv.title === 'Main Conversation' || /^Conversation \d+$/.test(conv.title))
    ) {
      const snippet = String(userText).trim().replace(/\s+/g, ' ').slice(0, 46);
      if (snippet) conv.title = snippet;
    }
    conv.messages.push({
      id: `${now}-u`,
      role: 'user',
      content: userText,
      source,
      timestamp: iso,
    });
  }

  conv.messages.push({
    id: `${now}-a`,
    role: 'assistant',
    content: result.reply,
    provider: result.provider,
    model: result.model,
    latencyMs: result.latencyMs,
    tokens: result.tokens,
    fallbackNotice: result.fallbackNotice || null,
    activeSkills: result.activeSkills || [],
    toolCalls: result.toolCalls || [],
    source,
    timestamp: iso,
  });

  if (conv.messages.length > MAX_MESSAGES_PER_THREAD) {
    conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_THREAD);
  }
  conv.updatedAt = iso;
  saveStore();
  mirrorActiveConversationToObsidian(conv);
  if (!skipManagerSync) {
    notifySyncListeners('append', conv);
  }
  broadcastEvent('chat_updated', {
    conversationId: conv.id,
    source,
    count: conv.messages.length,
  });
  return conv;
}

export function appendProactiveMessage(
  text,
  { source = 'proactive', reason = 'update', model = 'jarvis-proactive', toolCalls = [], skipManagerSync = false } = {}
) {
  const clean = String(text || '').trim();
  if (!clean) return getActiveConversation();
  const conv = getActiveConversation();
  const now = Date.now();
  const iso = new Date(now).toISOString();

  conv.messages.push({
    id: `${now}-p`,
    role: 'assistant',
    content: clean,
    provider: 'proactive',
    model,
    proactive: true,
    proactiveReason: reason,
    toolCalls: Array.isArray(toolCalls) ? toolCalls : [],
    source,
    timestamp: iso,
  });

  if (conv.messages.length > MAX_MESSAGES_PER_THREAD) {
    conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_THREAD);
  }
  conv.updatedAt = iso;
  saveStore();
  mirrorActiveConversationToObsidian(conv);
  if (!skipManagerSync) {
    notifySyncListeners('append', conv);
  }
  broadcastEvent('chat_updated', {
    conversationId: conv.id,
    source,
    proactive: true,
    reason,
    count: conv.messages.length,
  });
  return conv;
}

export function getLlmContext(maxRecent = RECENT_CONTEXT_COUNT) {
  const conv = getActiveConversation();
  const recentMessages = conv.messages
    .slice(-maxRecent)
    .map((m) => ({ role: m.role, content: String(m.content || '') }));
  return {
    conversationId: conv.id,
    title: conv.title,
    summary: conv.summary || '',
    recentMessages,
  };
}

export async function maybeUpdateRollingSummary(runSmallTaskFn) {
  if (summarizing || !runSmallTaskFn) return;
  const conv = getActiveConversation();
  const cutoffIdx = Math.max(0, conv.messages.length - RECENT_CONTEXT_COUNT);
  if (cutoffIdx - (conv.summarizedCount || 0) < 14) return;

  summarizing = true;
  try {
    const sliceToSummarize = conv.messages.slice(conv.summarizedCount || 0, cutoffIdx);
    const transcript = sliceToSummarize
      .map((m) => `${m.role === 'user' ? 'User' : 'JARVIS'}: ${String(m.content || '').slice(0, 300)}`)
      .join('\n');

    const prompt = `Update this concise running conversation summary so J.A.R.V.I.S. maintains seamless continuity across restarts.
Keep all project names, codenames, decisions, tasks, and user preferences intact in <= 180 words.
Previous summary: ${conv.summary || '(none)'}

New turns to fold in:
${transcript}`;

    const nextSummary = (await runSmallTaskFn(prompt)).trim();
    if (nextSummary) {
      conv.summary = nextSummary;
      conv.summarizedCount = cutoffIdx;
      saveStore();
      mirrorActiveConversationToObsidian(conv);
    }
  } catch (err) {
    console.warn('[Conversations] Summary update failed:', err.message);
  } finally {
    summarizing = false;
  }
}
