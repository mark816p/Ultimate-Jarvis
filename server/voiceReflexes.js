import { broadcastEvent } from './events.js';
import * as conversationStore from './conversationStore.js';
import * as backgroundCoding from './backgroundCoding.js';

const TAB_ROUTES = [
  { rx: /\b(team|employees?|agents?|coworkers?|openbot|workforce|home|main\s+screen)\b/i, tab: 'team', label: 'the Employee Agents Workspace' },
  { rx: /\b(memory|obsidian|vault|notes)\b/i, tab: 'memory', label: 'the Memory Vault' },
  { rx: /\b(stat|stats|statistics|telemetry|analytics)\b/i, tab: 'stats', label: 'Statistics' },
  { rx: /\b(active\s+tasks?|concurrent|claude\s+code)\b/i, tab: 'active', label: 'Active Tasks' },
  { rx: /\b(tasks?|schedules?|automations?|to-?do)\b/i, tab: 'tasks', label: 'Tasks & Schedules' },
  { rx: /\b(skills?)\b/i, tab: 'tools', subTab: 'skills', label: 'Skills' },
  { rx: /\b(tools?|mcp|plugins?|servers?)\b/i, tab: 'tools', subTab: 'mcp', label: 'MCP Servers & Tools' },
  { rx: /\b(chat|conversation)\b/i, tab: 'chat', label: 'Chat' },
  { rx: /\b(hud|orb|voice\s+orb|reactor)\b/i, tab: 'hud', label: 'the Voice Orb HUD' },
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
      conversationStore.clearActiveConversation();
    }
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

  // 4. Instant Background Coding Dispatch (guarded so informational questions are never hijacked)
  const rawTrimmed = String(rawText || '').trim();
  const isQuestion =
    rawTrimmed.endsWith('?') ||
    /^(?:what|why|how|when|where|who|which|explain|describe|tell\s+me|can\s+you\s+explain|is\s+there|are\s+there|do\s+we|does\s+it)\b/i.test(
      clean
    );

  const isCodingCommand =
    !isQuestion &&
    clean.length >= 12 &&
    (/^(?:please\s+)?(?:in\s+the\s+background\s+)?(?:code|write\s+(?:the\s+)?code(?:\s+for|\s+to)?|implement|refactor|fix\s+(?:the\s+)?(?:bug|issue|error)|debug|build\s+(?:a|an|the)|add\s+(?:a|an|the)\s+(?:feature|endpoint|component|function|test|page)|create\s+(?:a|an|the)\s+(?:script|component|endpoint|file|function|test)|update\s+(?:the\s+)?(?:code|file|component|server|client))\b/i.test(
      clean
    ) ||
      (/\bbackground\b/i.test(clean) && /\b(?:code|coding|fix|implement|refactor|build|debug|edit)\b/i.test(clean)));

  if (isCodingCommand) {
    const dispatched = backgroundCoding.dispatchBackgroundCoding({
      prompt: clean,
      notifyOnDone: true,
      askFollowUpAfterPlan: /\bplan\b/i.test(clean),
    });
    return {
      reply: "On that, sir. I'm coding that in the background now — I'll update you as soon as it's ready.",
      provider: 'reflex',
      model: 'instant-reflex',
      latencyMs: 3,
      tokens: 0,
      fallbackNotice: null,
      activeSkills: [],
      toolCalls: [
        {
          name: 'background_code',
          server: 'Background Coder',
          ok: true,
          preview: JSON.stringify(dispatched),
        },
      ],
    };
  }

  return null;
}
