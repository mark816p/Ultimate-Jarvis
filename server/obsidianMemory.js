import fs from 'node:fs';
import path from 'node:path';
import { getSettings } from './config.js';
import { broadcastEvent } from './events.js';

function getVaultRoot() {
  return getSettings().vaultPath;
}

function ensureVaultStructure() {
  const root = getVaultRoot();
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
      content: `# J.A.R.V.I.S. Obsidian Memory Vault\n\nThis vault serves as J.A.R.V.I.S.'s persistent long-term memory. You may open this folder directly as an **Obsidian Vault**.\n\n- [[Profile/User-Profile]] — Persistent identity & preferences\n- [[Memory/Facts]] — Learned facts, decisions, and context\n- [[Tasks/Tasks]] — Synchronized tasks and scheduled automations\n- \`Daily/\` — Timestamped interaction & automation logs\n- \`Knowledge/\` — Domain notes and reference documents\n`,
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
  broadcastEvent('memory_updated', { path: cleanRel });
  return readNote(cleanRel);
}

export function deleteNote(relPath) {
  ensureVaultStructure();
  const abs = resolveSafeNotePath(relPath);
  if (fs.existsSync(abs)) {
    fs.unlinkSync(abs);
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
  const sections = [];

  const readSafe = (rel, maxLen) => {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) return '';
    const txt = fs.readFileSync(p, 'utf8').trim();
    return txt.length > maxLen ? txt.slice(-maxLen) : txt;
  };

  const profile = readSafe('Profile/User-Profile.md', 900);
  if (profile) sections.push(`### User Profile\n${profile}`);

  const facts = readSafe('Memory/Facts.md', 1400);
  if (facts) sections.push(`### Known Facts & Preferences\n${facts}`);

  const todayRel = `Daily/${getDateStr(0)}.md`;
  const todayLog = readSafe(todayRel, 900);
  if (todayLog) sections.push(`### Today's Log (${getDateStr(0)})\n${todayLog}`);

  const tasks = readSafe('Tasks/Tasks.md', 600);
  if (tasks) sections.push(`### Active Tasks\n${tasks}`);

  // Keyword match against Knowledge/ notes
  const words = (query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  if (words.length > 0) {
    const knowledgeDir = path.join(root, 'Knowledge');
    if (fs.existsSync(knowledgeDir)) {
      const files = fs.readdirSync(knowledgeDir).filter((f) => f.endsWith('.md'));
      for (const f of files.slice(0, 12)) {
        const text = fs.readFileSync(path.join(knowledgeDir, f), 'utf8');
        const lower = (f + ' ' + text).toLowerCase();
        if (words.some((w) => lower.includes(w))) {
          sections.push(`### Knowledge: ${f}\n${text.slice(0, 500)}`);
          break;
        }
      }
    }
  }

  const combined = sections.join('\n\n');
  return combined.slice(0, 3800);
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

/**
 * Extract durable facts using Gemini small-task helper and persist to Obsidian vault.
 */
export async function extractAndStore(userText, assistantText, runSmallTaskFn) {
  try {
    ensureVaultStructure();
    if (!userText || userText.trim().length < 3) return false;

    const prompt = `Analyze this conversation turn between the user and J.A.R.V.I.S.
Extract ONLY real, durable personal facts explicitly stated by the user (user's name, real preferences, real projects, work/study details, goals, tools they use, recurring schedules, important decisions).
STRICT RULES:
- Ignore assistant filler, greetings, generic questions, and any fictional sci-fi/roleplay phrasing.
- Never invent or infer facts the user did not actually state.
- If the user did not state any durable personal fact, return empty arrays [].
Return STRICT valid JSON only with no markdown fences:
{"facts": ["..."], "profileUpdates": ["..."], "summary": "1 concise sentence summary of the exchange"}

User: ${userText.slice(0, 1200)}
JARVIS: ${assistantText.slice(0, 1200)}`;

    const raw = await runSmallTaskFn(prompt);
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return false;

    const parsed = JSON.parse(match[0]);
    let changed = false;

    if (appendUniqueBullets(path.join('Memory', 'Facts.md'), parsed.facts)) {
      changed = true;
    }
    if (appendUniqueBullets(path.join('Profile', 'User-Profile.md'), parsed.profileUpdates)) {
      changed = true;
    }

    const summary = (parsed.summary || '').trim() || `User asked: "${userText.slice(0, 100)}"`;
    appendDailyLog('Interaction', `**User**: ${userText.slice(0, 260)}\n**Summary**: ${summary}`);

    if (changed) {
      broadcastEvent('memory_updated', { factsAdded: parsed.facts?.length || 0 });
    }
    return true;
  } catch (err) {
    // Still log brief daily interaction even if extraction JSON fails
    try {
      appendDailyLog('Interaction', `**User**: ${userText.slice(0, 240)}`);
    } catch {}
    return false;
  }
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
  broadcastEvent('memory_updated', { path: 'Tasks/Tasks.md' });
}
