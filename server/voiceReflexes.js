import fs from 'node:fs';
import { CHAT_HISTORY_FILE } from './config.js';
import { broadcastEvent } from './events.js';

const TAB_ROUTES = [
  { rx: /\b(memory|obsidian|vault|notes)\b/i, tab: 'memory', label: 'the Memory Vault' },
  { rx: /\b(stat|stats|statistics|telemetry|analytics)\b/i, tab: 'stats', label: 'Statistics' },
  { rx: /\b(active\s+tasks?|concurrent|claude\s+code)\b/i, tab: 'active', label: 'Active Tasks' },
  { rx: /\b(tasks?|schedules?|automations?|to-?do)\b/i, tab: 'tasks', label: 'Tasks & Schedules' },
  { rx: /\b(skills?)\b/i, tab: 'tools', subTab: 'skills', label: 'Skills' },
  { rx: /\b(tools?|mcp|plugins?|servers?)\b/i, tab: 'tools', subTab: 'mcp', label: 'MCP Servers & Tools' },
  { rx: /\b(chat|conversation)\b/i, tab: 'chat', label: 'Chat' },
  { rx: /\b(hud|orb|home|main\s+screen|reactor)\b/i, tab: 'hud', label: 'the Voice Orb HUD' },
];

/**
 * Deterministic sub-10ms voice/chat reflexes (inspired by Kalliope & alexylem/jarvis).
 * Returns null if the utterance requires full LLM reasoning or external tools.
 */
export function matchAndRunReflex(rawText, { clearHistoryFn } = {}) {
  const clean = String(rawText || '')
    .trim()
    .replace(/^(?:hey|hi|hello|ok|okay|yo)?\s*(?:jarvis|j\.a\.r\.v\.i\.s\.?)[,:\s-]*/i, '')
    .replace(/[.!?]+$/, '')
    .trim();

  if (!clean) return null;

  // 1. Instant Tab Navigation (only pure navigation commands, not multi-clause requests)
  const navMatch = clean.match(
    /^(?:please\s+)?(?:open|show|go\s+to|switch\s+to|navigate\s+to|take\s+me\s+to|view)\s+(?:the\s+)?(.+?)(?:\s+(?:tab|page|view|screen|panel))?$/i
  );
  if (navMatch && clean.split(/\s+/).length <= 8 && !/\b(and|then|with|about)\b/i.test(clean)) {
    const target = navMatch[1].trim();
    const route = TAB_ROUTES.find((r) => r.rx.test(target));
    if (route) {
      broadcastEvent('ui_navigate', { tab: route.tab, subTab: route.subTab });
      return {
        reply: `Right away, sir. Opening ${route.label}.`,
        provider: 'reflex',
        model: 'instant-reflex',
        latencyMs: 2,
        tokens: 0,
        fallbackNotice: null,
        activeSkills: [],
        toolCalls: [
          {
            name: 'navigate_tab',
            server: 'App UI',
            ok: true,
            preview: JSON.stringify({ navigated: true, tab: route.tab, subTab: route.subTab || null }),
          },
        ],
      };
    }
  }

  // 2. Instant Time / Date Lookup
  if (/^(?:what(?:'s|\s+is)\s+the\s+(?:current\s+)?time|what\s+time\s+is\s+it|tell\s+me\s+the\s+time)$/i.test(clean)) {
    const nowStr = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return {
      reply: `It is currently ${nowStr}, sir.`,
      provider: 'reflex',
      model: 'instant-reflex',
      latencyMs: 1,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [],
    };
  }

  if (/^(?:what(?:'s|\s+is)\s+today(?:'s)?\s+date|what\s+day\s+is\s+(?:it|today)|tell\s+me\s+the\s+date)$/i.test(clean)) {
    const dateStr = new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return {
      reply: `Today is ${dateStr}, sir.`,
      provider: 'reflex',
      model: 'instant-reflex',
      latencyMs: 1,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [],
    };
  }

  // 3. Instant Chat Reset
  if (/^(?:start\s+(?:a\s+)?new\s+chat|new\s+chat|clear\s+(?:the\s+)?chat(?:\s+history)?)$/i.test(clean)) {
    if (clearHistoryFn) {
      clearHistoryFn();
    } else {
      fs.writeFileSync(CHAT_HISTORY_FILE, '[]', 'utf8');
    }
    broadcastEvent('ui_action', { action: 'clear_chat' });
    broadcastEvent('chat_updated', { source: 'reflex', count: 0 });
    return {
      reply: 'Certainly, sir. I have cleared the slate for a fresh conversation.',
      provider: 'reflex',
      model: 'instant-reflex',
      latencyMs: 2,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [
        {
          name: 'settings_control',
          server: 'Settings',
          ok: true,
          preview: JSON.stringify({ clearedChat: true }),
        },
      ],
    };
  }

  return null;
}
