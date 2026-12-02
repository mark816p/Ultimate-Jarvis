import fs from 'node:fs';
import path from 'node:path';
import { SKILLS_DIR, SKILLS_STATE_FILE, LOCAL_SKILL_ROOTS } from './config.js';
import { broadcastEvent } from './events.js';

const SEED_SKILLS = [
  {
    slug: 'daily-briefing',
    name: 'Daily Executive Briefing',
    description:
      'Deliver a crisp, structured J.A.R.V.I.S. daily briefing covering active priorities, schedule status, and actionable next steps.',
    body: `# Daily Executive Briefing

When activated (or invoked with \`/daily-briefing\`), organize the response cleanly into:

1. **System & Operational Status** — Brief status of active context and memory highlights.
2. **Priority Directives** — Top 3 actionable priorities inferred from Obsidian memory and tasks.
3. **Recommended Next Action** — One clear, immediate suggestion for the user to approve or begin.

Keep the briefing concise, articulate, and ready to be spoken aloud naturally.`,
  },
  {
    slug: 'code-architect',
    name: 'Code & Systems Architect',
    description:
      'Analyze software architecture, diagnose bugs step-by-step, and propose clean, minimal, production-ready implementations.',
    body: `# Code & Systems Architect

When designing or reviewing software:

- Diagnose root causes before proposing edits.
- Favor minimal, modular solutions with zero duplicated logic.
- Explicitly note edge cases, security considerations, and verification commands.
- Present code and architectural trade-offs concisely.`,
  },
  {
    slug: 'deep-research',
    name: 'Deep Analytical Research',
    description:
      'Break complex questions into structured hypotheses, multi-angle analysis, trade-offs, and a clear executive conclusion.',
    body: `# Deep Analytical Research

For complex research, strategy, or technical comparison queries:

1. **Executive Summary** — Direct answer upfront in 2–3 sentences.
2. **Key Factors & Trade-Offs** — Structured comparison bullets or table.
3. **Risks & Unknowns** — Explicit caveats or missing information.
4. **Recommendation** — Concrete next step tailored to the user's context.`,
  },
];

function ensureSeedSkills() {
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  const existingDirs = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory());

  if (existingDirs.length === 0) {
    for (const s of SEED_SKILLS) {
      const dir = path.join(SKILLS_DIR, s.slug);
      fs.mkdirSync(dir, { recursive: true });
      const content = `---\nname: ${s.name}\ndescription: ${s.description}\n---\n\n${s.body}\n`;
      fs.writeFileSync(path.join(dir, 'SKILL.md'), content, 'utf8');
    }
  }
}

ensureSeedSkills();

function loadSkillState() {
  try {
    if (fs.existsSync(SKILLS_STATE_FILE)) {
      return JSON.parse(fs.readFileSync(SKILLS_STATE_FILE, 'utf8')) || {};
    }
  } catch {}
  return {};
}

let skillState = loadSkillState();

function saveSkillState() {
  fs.writeFileSync(SKILLS_STATE_FILE, JSON.stringify(skillState, null, 2), 'utf8');
}

function parseSkillMarkdown(raw, fallbackSlug) {
  const text = String(raw || '');
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  let name = fallbackSlug;
  let description = '';
  let body = text.trim();

  if (fmMatch) {
    const fm = fmMatch[1];
    body = fmMatch[2].trim();
    const nameLine = fm.match(/^name:\s*(.+)$/m);
    const descLine = fm.match(/^description:\s*(.+)$/m);
    if (nameLine) name = nameLine[1].trim().replace(/^["']|["']$/g, '');
    if (descLine) description = descLine[1].trim().replace(/^["']|["']$/g, '');
  }

  return { name, description, body, raw: text };
}

function scanDirectorySkills(rootDir, source) {
  if (!rootDir || !fs.existsSync(rootDir)) return [];
  const items = [];
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(rootDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    try {
      const raw = fs.readFileSync(skillFile, 'utf8');
      const parsed = parseSkillMarkdown(raw, entry.name);
      const id = `${source}:${entry.name}`;
      const st = skillState[id] || {};
      const defaultEnabled = source === 'workspace';
      items.push({
        id,
        slug: entry.name,
        source,
        filePath: skillFile,
        name: parsed.name || entry.name,
        description: parsed.description || '',
        body: parsed.body,
        raw: parsed.raw,
        enabled: st.enabled !== undefined ? Boolean(st.enabled) : defaultEnabled,
        pinned: Boolean(st.pinned),
      });
    } catch {}
  }

  return items;
}

export function listSkills() {
  ensureSeedSkills();
  const workspaceSkills = scanDirectorySkills(SKILLS_DIR, 'workspace');

  const localSeen = new Set();
  const localSkills = [];
  for (const root of LOCAL_SKILL_ROOTS) {
    for (const s of scanDirectorySkills(root, 'local')) {
      if (localSeen.has(s.slug)) continue;
      localSeen.add(s.slug);
      localSkills.push(s);
    }
  }

  return [...workspaceSkills, ...localSkills].sort((a, b) => {
    if (a.source !== b.source) return a.source === 'workspace' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function getSkill(id) {
  const found = listSkills().find((s) => s.id === id || s.slug === id);
  if (!found) throw new Error('Skill not found');
  return found;
}

export function saveSkill({ slug, name, description = '', body = '' }) {
  const cleanSlug = String(slug || name || '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleanSlug) throw new Error('Skill slug/name is required');

  const dir = path.join(SKILLS_DIR, cleanSlug);
  fs.mkdirSync(dir, { recursive: true });
  const content = `---\nname: ${String(name || cleanSlug).trim()}\ndescription: ${String(
    description || ''
  ).trim()}\n---\n\n${String(body || '').trim()}\n`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), content, 'utf8');

  const id = `workspace:${cleanSlug}`;
  if (!skillState[id]) {
    skillState[id] = { enabled: true, pinned: false };
    saveSkillState();
  }
  broadcastEvent('skills_updated', { id });
  return getSkill(id);
}

export function deleteSkill(id) {
  const skill = getSkill(id);
  if (skill.source !== 'workspace') {
    throw new Error('Only workspace JARVIS skills can be deleted; local skills can be disabled.');
  }
  const dir = path.dirname(skill.filePath);
  fs.rmSync(dir, { recursive: true, force: true });
  delete skillState[skill.id];
  saveSkillState();
  broadcastEvent('skills_updated', { id, deleted: true });
  return { ok: true };
}

export function setSkillState(id, patch) {
  const skill = getSkill(id);
  const prev = skillState[skill.id] || {
    enabled: skill.source === 'workspace',
    pinned: false,
  };
  skillState[skill.id] = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled,
    pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : prev.pinned,
  };
  saveSkillState();
  broadcastEvent('skills_updated', { id: skill.id });
  return getSkill(skill.id);
}

/**
 * Determine which enabled skills apply to the current user message:
 * - Pinned skills (always active)
 * - Explicitly invoked `/slug` skills
 * - Top keyword-matched enabled skills
 */
export function resolveActiveSkills(userMessage = '') {
  const enabled = listSkills().filter((s) => s.enabled);
  const lowerMsg = String(userMessage || '').toLowerCase();
  const words = lowerMsg.split(/[^a-z0-9-]+/).filter((w) => w.length >= 4);

  const active = [];
  const seenIds = new Set();

  // 1. Pinned + explicit /slug mentions
  for (const s of enabled) {
    const slashToken = `/${s.slug.toLowerCase()}`;
    if (s.pinned || lowerMsg.includes(slashToken)) {
      active.push(s);
      seenIds.add(s.id);
    }
  }

  // 2. Keyword matching against name + description (up to 2 additional matches)
  const scored = [];
  for (const s of enabled) {
    if (seenIds.has(s.id)) continue;
    const hay = `${s.slug} ${s.name} ${s.description}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) score += 1;
    }
    if (score > 0) scored.push({ skill: s, score });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const item of scored.slice(0, 2)) {
    active.push(item.skill);
    seenIds.add(item.skill.id);
  }

  return {
    active,
    catalog: enabled.filter((s) => !seenIds.has(s.id)),
  };
}
