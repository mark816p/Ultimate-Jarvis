import fs from 'node:fs';
import path from 'node:path';
import { getSettings } from './config.js';
import { broadcastEvent } from './events.js';

let initializedVaultRoot = null;
let contextCache = {
  vaultRoot: null,
  dateStr: null,
  baseContext: null,
  knowledgeFiles: null,
};

export function invalidateMemoryCache() {
  contextCache = {
    vaultRoot: null,
    dateStr: null,
    baseContext: null,
    knowledgeFiles: null,
  };
}

function getVaultRoot() {
  return getSettings().vaultPath;
}

function ensureVaultStructure() {
  const root = path.resolve(getVaultRoot());
  if (initializedVaultRoot === root && fs.existsSync(root)) return;
  const dirs = [
    root,
    path.join(root, '.obsidian'),
    path.join(root, 'Profile'),
    path.join(root, 'Memory'),
    path.join(root, 'Daily'),
    path.join(root, 'Tasks'),
    path.join(root, 'Knowledge'),
  ];
  for (const d of dirs) {
    fs.mkdirSync(d, { recursive: true });
  }

  const files = [
    {
      rel: path.join('.obsidian', 'app.json'),
      content: JSON.stringify(
        {
          alwaysUpdateLinks: true,
          newFileLocation: 'folder',
          newFileFolderPath: 'Knowledge',
          showLineNumber: true,
        },
        null,
        2
      ),
    },
    {
      rel: 'JARVIS-Index.md',
      content: `# J.A.R.V.I.S. Obsidian Memory Vault\n\nThis vault serves as J.A.R.V.I.S.'s persistent long-term memory. You may open this folder directly as an **Obsidian Vault**.\n\n- [[Memory/Conversation-Memory]] — Rolling episodic digest updated on every conversation\n- [[Profile/User-Profile]] — Persistent identity & preferences\n- [[Memory/Facts]] — Learned facts, decisions, and session takeaways\n- [[Tasks/Tasks]] — Synchronized tasks and scheduled automations\n- \`Daily/\` — Timestamped interaction & automation logs\n- \`Knowledge/\` — Domain notes and reference documents\n`,
    },
    {
      rel: path.join('Profile', 'User-Profile.md'),
      content: `# User Profile\n\n- **Preferred Assistant**: J.A.R.V.I.S.\n- **Communication Style**: Formal yet warm, concise, proactive\n`,
    },
    {
      rel: path.join('Memory', 'Facts.md'),
      content: `# Long-Term Memory Facts\n\n_Automatically curated by J.A.R.V.I.S. from conversations._\n\n`,
    },
    {
      rel: path.join('Memory', 'Conversation-Memory.md'),
      content: `# Conversation Memory Digest\n\n_Updated automatically on every interaction (newest first)._\n\n`,
    },
    {
      rel: path.join('Tasks', 'Tasks.md'),
      content: `# Tasks & Scheduled Directives\n\n_Synchronized automatically with the J.A.R.V.I.S. Task Scheduler._\n\n`,
    },
  ];

  for (const f of files) {
    const abs = path.join(root, f.rel);
    if (!fs.existsSync(abs)) {
      fs.writeFileSync(abs, f.content, 'utf8');
    }
  }
  initializedVaultRoot = root;
}

ensureVaultStructure();

function resolveSafeNotePath(relPath) {
  const root = path.resolve(getVaultRoot());
  const normalized = (relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const target = path.resolve(root, normalized);
  if (!target.startsWith(root + path.sep) && target !== root) {
    throw new Error('Invalid vault path');
  }
  return target;
}

function getDateStr(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function cleanTurnText(raw) {
  return String(raw || '')
    .replace(/\[Rolling Ambient Conversation Context[\s\S]*?\[Direct Wake Utterance\]\s*/gi, '')
    .replace(/\[Instruction:[\s\S]*?\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Walk vault and list all .md files with metadata.
 */
export function listNotes() {
  ensureVaultStructure();
  const root = path.resolve(getVaultRoot());
  const results = [];

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const stat = fs.statSync(full);
        const rel = path.relative(root, full).replace(/\\/g, '/');
        results.push({
          path: rel,
          name: entry.name,
          folder: path.dirname(rel) === '.' ? 'Root' : path.dirname(rel),
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  walk(root);
  results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { vaultPath: root, notes: results };
}

export function readNote(relPath) {
  ensureVaultStructure();
  const abs = resolveSafeNotePath(relPath);
  if (!fs.existsSync(abs)) {
    throw new Error('Note not found');
  }
  const stat = fs.statSync(abs);
  return {
    path: relPath.replace(/\\/g, '/'),
    content: fs.readFileSync(abs, 'utf8'),
    updatedAt: stat.mtime.toISOString(),
  };
}

export function writeNote(relPath, content) {
  ensureVaultStructure();
  let cleanRel = (relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleanRel.endsWith('.md')) cleanRel += '.md';
  const abs = resolveSafeNotePath(cleanRel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content ?? '', 'utf8');
  invalidateMemoryCache();
  broadcastEvent('memory_updated', { path: cleanRel });
  return readNote(cleanRel);
}

export function deleteNote(relPath) {
  ensureVaultStructure();
  const abs = resolveSafeNotePath(relPath);
  if (fs.existsSync(abs)) {
    fs.unlinkSync(abs);
    invalidateMemoryCache();
    broadcastEvent('memory_updated', { path: relPath, deleted: true });
  }
  return { ok: true };
}

export function searchNotes(query) {
  ensureVaultStructure();
  const q = (query || '').trim().toLowerCase();
  const { notes } = listNotes();
  if (!q) return notes;
  const root = path.resolve(getVaultRoot());
  const matches = [];
  for (const note of notes) {
    const content = fs.readFileSync(path.join(root, note.path), 'utf8');
    const idx = content.toLowerCase().indexOf(q);
    if (note.path.toLowerCase().includes(q) || idx !== -1) {
      const start = Math.max(0, idx - 60);
      const snippet =
        idx !== -1 ? content.slice(start, Math.min(content.length, idx + 140)).replace(/\s+/g, ' ') : '';
      matches.push({ ...note, snippet });
    }
  }
  return matches;
}

/**
 * Build Obsidian memory context injected into JARVIS system prompt.
 */
export function buildContext(query = '') {
  ensureVaultStructure();
  const root = path.resolve(getVaultRoot());
  const dateStr = getDateStr(0);

  let baseContext = '';
  let knowledgeFiles = contextCache.knowledgeFiles;

  if (
    contextCache.vaultRoot === root &&
    contextCache.dateStr === dateStr &&
    typeof contextCache.baseContext === 'string'
  ) {
    baseContext = contextCache.baseContext;
  } else {
    const sections = [];

    const readTailSafe = (rel, maxLen) => {
      const p = path.join(root, rel);
      if (!fs.existsSync(p)) return '';
      const txt = fs.readFileSync(p, 'utf8').trim();
      return txt.length > maxLen ? txt.slice(-maxLen) : txt;
    };

    const readHeadSafe = (rel, maxLen) => {
      const p = path.join(root, rel);
      if (!fs.existsSync(p)) return '';
      const txt = fs.readFileSync(p, 'utf8').trim();
      return txt.length > maxLen ? txt.slice(0, maxLen) : txt;
    };

    const profile = readTailSafe('Profile/User-Profile.md', 800);
    if (profile) sections.push(`### User Profile\n${profile}`);

    const facts = readTailSafe('Memory/Facts.md', 1200);
    if (facts) sections.push(`### Known Facts & Preferences\n${facts}`);

    const convoDigest = readHeadSafe('Memory/Conversation-Memory.md', 1100);
    if (convoDigest) sections.push(`### Recent Conversation Memory\n${convoDigest}`);

    const todayRel = `Daily/${dateStr}.md`;
    const todayLog = readTailSafe(todayRel, 750);
    if (todayLog) sections.push(`### Today's Log (${dateStr})\n${todayLog}`);

    const tasks = readTailSafe('Tasks/Tasks.md', 500);
    if (tasks) sections.push(`### Active Tasks\n${tasks}`);

    baseContext = sections.join('\n\n');

    const knowledgeDir = path.join(root, 'Knowledge');
    knowledgeFiles = [];
    if (fs.existsSync(knowledgeDir)) {
      const files = fs.readdirSync(knowledgeDir).filter((f) => f.endsWith('.md')).slice(0, 12);
      for (const f of files) {
        const text = fs.readFileSync(path.join(knowledgeDir, f), 'utf8');
        knowledgeFiles.push({
          file: f,
          lower: `${f} ${text}`.toLowerCase(),
          preview: text.slice(0, 500),
        });
      }
    }

    contextCache = {
      vaultRoot: root,
      dateStr,
      baseContext,
      knowledgeFiles,
    };
  }

  let combined = baseContext;
  const words = (query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  if (words.length > 0 && Array.isArray(knowledgeFiles)) {
    for (const k of knowledgeFiles) {
      if (words.some((w) => k.lower.includes(w))) {
        combined = combined
          ? `${combined}\n\n### Knowledge: ${k.file}\n${k.preview}`
          : `### Knowledge: ${k.file}\n${k.preview}`;
        break;
      }
    }
  }

  return combined.slice(0, 4200);
}

/**
 * Append timestamped entry to Daily/YYYY-MM-DD.md.
 */
export function appendDailyLog(title, body) {
  ensureVaultStructure();
  const root = path.resolve(getVaultRoot());
  const dateStr = getDateStr(0);
  const dailyFile = path.join(root, 'Daily', `${dateStr}.md`);
  if (!fs.existsSync(dailyFile)) {
    fs.writeFileSync(dailyFile, `# Daily Log — ${dateStr}\n\n`, 'utf8');
  }
  const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false });
  const entry = `## [${timeStr}] ${title}\n${body.trim()}\n\n`;
  fs.appendFileSync(dailyFile, entry, 'utf8');
}

function appendUniqueBullets(relPath, items) {
  if (!Array.isArray(items) || items.length === 0) return false;
  const root = path.resolve(getVaultRoot());
  const abs = path.join(root, relPath);
  const existing = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  const lowerExisting = existing.toLowerCase();
  const newLines = [];
  for (const item of items) {
    const clean = String(item || '').trim().replace(/^[-*]\s*/, '');
    if (!clean || clean.length < 4) continue;
    if (!lowerExisting.includes(clean.toLowerCase())) {
      newLines.push(`- ${clean}`);
    }
  }
  if (newLines.length > 0) {
    const prefix = existing.endsWith('\n') || existing === '' ? '' : '\n';
    fs.appendFileSync(abs, `${prefix}${newLines.join('\n')}\n`, 'utf8');
    return true;
  }
  return false;
}

function updateConversationDigest(userClean, assistantClean, meta = {}) {
  const root = path.resolve(getVaultRoot());
  const abs = path.join(root, 'Memory', 'Conversation-Memory.md');
  const header = '# Conversation Memory Digest\n\n_Updated automatically on every interaction (newest first)._\n\n';
  const existing = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : header;
  const bodyPart = existing.split(/^## \[/m).slice(1).map((s) => `## [${s.trim()}`);

  const dateStr = getDateStr(0);
  const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false });
  const srcLabel = meta.source || 'chat';
  const modelLabel = meta.model ? ` · ${meta.model}` : '';
  const entry = [
    `## [${dateStr} ${timeStr}] (${srcLabel}${modelLabel})`,
    `- **User**: ${userClean.slice(0, 260)}`,
    `- **J.A.R.V.I.S.**: ${assistantClean.slice(0, 320)}`,
  ].join('\n');

  const nextEntries = [entry, ...bodyPart].slice(0, 30);
  fs.writeFileSync(abs, `${header}${nextEntries.join('\n\n')}\n`, 'utf8');
}

/**
 * Phase 1: Synchronous immediate write guaranteed on EVERY turn (chat, voice, wake, reflex).
 */
export function recordImmediateTurn(userText, assistantText, meta = {}) {
  try {
    ensureVaultStructure();
    const userClean = cleanTurnText(userText);
    const assistantClean = cleanTurnText(assistantText);
    if (!userClean) return false;

    const metaBits = [
      meta.source ? `Source: ${meta.source}` : null,
      meta.model ? `Model: ${meta.model}` : null,
      Array.isArray(meta.toolCalls) && meta.toolCalls.length > 0
        ? `Tools: ${meta.toolCalls.map((t) => t.name).join(', ')}`
        : null,
    ].filter(Boolean);

    const dailyLines = [`**User**: ${userClean.slice(0, 360)}`];
    if (assistantClean) {
      dailyLines.push(`**J.A.R.V.I.S.**: ${assistantClean.slice(0, 420)}`);
    }
    if (metaBits.length > 0) {
      dailyLines.push(`_${metaBits.join(' | ')}_`);
    }
    appendDailyLog('Interaction', dailyLines.join('\n'));
    updateConversationDigest(userClean, assistantClean || 'Acknowledged.', meta);
    invalidateMemoryCache();

    broadcastEvent('memory_updated', {
      immediate: true,
      path: 'Memory/Conversation-Memory.md',
    });
    return true;
  } catch (err) {
    console.warn('[Obsidian] Immediate memory write failed:', err.message);
    return false;
  }
}

/**
 * Two-Phase Guaranteed Memory Update:
 * 1) Immediately writes Daily log + Conversation-Memory.md and notifies UI
 * 2) Asynchronously extracts durable facts, takeaways, profile updates, and optional Knowledge topic note
 */
export async function recordAndExtractTurn(userText, assistantText, meta = {}, runSmallTaskFn = null) {
  const userClean = cleanTurnText(userText);
  const assistantClean = cleanTurnText(assistantText);
  if (!userClean) return false;

  recordImmediateTurn(userClean, assistantClean, meta);

  if (!runSmallTaskFn) return true;

  try {
    const prompt = `Analyze this conversation turn between the user and J.A.R.V.I.S.
Extract real facts, decisions, user preferences, and concise useful takeaways from this exchange.
STRICT RULES:
- Never invent facts not stated in the turn.
- Ignore generic one-word greetings ("hi", "hello") unless a personal preference or context was shared.
- Keep each bullet concise (<= 18 words).
Return STRICT valid JSON only with no markdown fences:
{"facts": ["..."], "profileUpdates": ["..."], "knowledgeTopic": null, "knowledgeNote": null}
(If a substantive technical/research topic was discussed, set knowledgeTopic to a short TitleCase filename without .md and knowledgeNote to 2-4 crisp bullet takeaways.)

User: ${userClean.slice(0, 1200)}
JARVIS: ${assistantClean.slice(0, 1200)}`;

    const raw = await runSmallTaskFn(prompt);
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return true;

    const parsed = JSON.parse(match[0]);
    let changed = false;

    if (appendUniqueBullets(path.join('Memory', 'Facts.md'), parsed.facts)) {
      changed = true;
    }
    if (appendUniqueBullets(path.join('Profile', 'User-Profile.md'), parsed.profileUpdates)) {
      changed = true;
    }

    if (parsed.knowledgeTopic && parsed.knowledgeNote) {
      const safeTopic = String(parsed.knowledgeTopic)
        .replace(/[^a-zA-Z0-9\s_-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 48);
      if (safeTopic.length >= 3) {
        const root = path.resolve(getVaultRoot());
        const topicFile = path.join(root, 'Knowledge', `${safeTopic}.md`);
        const existing = fs.existsSync(topicFile)
          ? fs.readFileSync(topicFile, 'utf8')
          : `# ${parsed.knowledgeTopic}\n\n`;
        const datePrefix = `\n## ${getDateStr(0)}\n${String(parsed.knowledgeNote).trim()}\n`;
        if (!existing.includes(String(parsed.knowledgeNote).trim().slice(0, 40))) {
          fs.writeFileSync(topicFile, `${existing.trimEnd()}${datePrefix}`, 'utf8');
          changed = true;
        }
      }
    }

    if (changed) {
      invalidateMemoryCache();
      broadcastEvent('memory_updated', { factsAdded: parsed.facts?.length || 0 });
    }
    return true;
  } catch {
    return false;
  }
}

export async function extractAndStore(userText, assistantText, runSmallTaskFn) {
  return await recordAndExtractTurn(userText, assistantText, {}, runSmallTaskFn);
}

/**
 * Mirror tasks & scheduled tasks into Obsidian Tasks/Tasks.md.
 */
export function syncTasksToVault(tasks = [], schedules = []) {
  ensureVaultStructure();
  const root = path.resolve(getVaultRoot());
  const lines = [
    '# Tasks & Scheduled Directives',
    '',
    '_Synchronized automatically with the J.A.R.V.I.S. Task Scheduler._',
    '',
    '## Active Tasks',
    '',
  ];

  const openTasks = tasks.filter((t) => t.status !== 'done');
  const doneTasks = tasks.filter((t) => t.status === 'done');

  if (openTasks.length === 0) {
    lines.push('_No pending tasks._');
  } else {
    for (const t of openTasks) {
      const due = t.dueDate ? ` (Due: ${t.dueDate})` : '';
      lines.push(`- [ ] **[${(t.priority || 'medium').toUpperCase()}]** ${t.title}${due}`);
      if (t.description) lines.push(`  - ${t.description}`);
    }
  }

  lines.push('', '## Completed Tasks', '');
  if (doneTasks.length === 0) {
    lines.push('_No completed tasks yet._');
  } else {
    for (const t of doneTasks.slice(0, 30)) {
      lines.push(`- [x] ${t.title}`);
    }
  }

  lines.push('', '## Scheduled Automations', '');
  if (schedules.length === 0) {
    lines.push('_No scheduled automations configured._');
  } else {
    lines.push('| Name | Schedule | Status | Next Run |');
    lines.push('| --- | --- | --- | --- |');
    for (const s of schedules) {
      const schedDesc =
        s.scheduleType === 'interval'
          ? `Every ${s.intervalMinutes}m`
          : s.scheduleType === 'daily'
          ? `Daily @ ${s.dailyTime}`
          : `Once (${s.runAt ? new Date(s.runAt).toLocaleString() : 'N/A'})`;
      const nextStr = s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : '—';
      lines.push(`| ${s.name} | ${schedDesc} | ${s.enabled ? 'Enabled' : 'Paused'} | ${nextStr} |`);
    }
  }

  lines.push('');
  fs.writeFileSync(path.join(root, 'Tasks', 'Tasks.md'), lines.join('\n'), 'utf8');
  invalidateMemoryCache();
  broadcastEvent('memory_updated', { path: 'Tasks/Tasks.md' });
}
