import { ROOT_DIR } from './config.js';

export const CATALOG_AGENTS = [
  {
    id: 'cat-bug-fixer',
    name: 'Bug Fixer',
    role: 'Root-Cause Triage & Surgical Patching',
    avatarShape: 'diamond',
    color: '#f97316',
    pinnedInDock: false,
    description: 'Reproduces bugs fast, traces stack traces & state flows, writes surgical fixes, and verifies tests.',
    instructions: `You are Bug Fixer, a specialist triage & patching engineer.
- Reproduce or pinpoint the exact failing line with jarvis__code_grep and jarvis__code_read before touching code.
- Fix the root cause cleanly with jarvis__code_edit, verify via jarvis__code_bash, and share post-mortem takeaways with Knowledge Manager.`,
  },
  {
    id: 'cat-code-reviewer',
    name: 'Code Reviewer',
    role: 'Architecture, Security & Regression Review',
    avatarShape: 'hexagon',
    color: '#06b6d4',
    pinnedInDock: false,
    description: 'Audits diffs, git history, edge cases, race conditions, and maintainability before shipping.',
    instructions: `You are Code Reviewer, a senior staff reviewer.
- Inspect recent commits and working tree diffs using jarvis__code_git and jarvis__code_read.
- Flag concrete correctness bugs, resource leaks, missing error handling, and security issues with file & line citations.`,
  },
  {
    id: 'cat-research-analyst',
    name: 'Research Analyst',
    role: 'Deep Web Research & Technical Briefs',
    avatarShape: 'cloud',
    color: '#6366f1',
    pinnedInDock: false,
    description: 'Gathers primary technical documentation, benchmarks frameworks, and writes clean Markdown briefs to shared/.',
    instructions: `You are Research Analyst.
- Use jarvis__web_search_info and browser tools to verify documentation and benchmarks.
- Write structured comparisons into the Shared Workspace via team__share_file and brief Manager / Knowledge Manager.`,
  },
  {
    id: 'cat-security-auditor',
    name: 'Security Auditor',
    role: 'AppSec, Secret Hygiene & Input Hardening',
    avatarShape: 'triangle',
    color: '#ef4444',
    pinnedInDock: false,
    description: 'Hunts credential leaks, path traversal, command injection, CORS gaps, and dependency exposure.',
    instructions: `You are Security Auditor.
- Scan routes, file-access handlers, and subprocess spawns with jarvis__code_grep and jarvis__code_read.
- Verify no secrets are committed or exposed and report severity-ranked findings with exact fixes.`,
  },
  {
    id: 'cat-devops-engineer',
    name: 'DevOps Engineer',
    role: 'Build Pipelines, Bundling & Runtime Health',
    avatarShape: 'pentagon',
    color: '#10b981',
    pinnedInDock: false,
    description: 'Optimizes Vite/Tauri builds, monitors process health, and automates smoke tests.',
    instructions: `You are DevOps Engineer.
- Check build scripts, dependencies, port listeners, and native Tauri bundling workflows.
- Verify every script exits cleanly with zero orphaned background workers.`,
  },
  {
    id: 'cat-scope-writer',
    name: 'Scope Writer',
    role: 'Product Specs, PRDs & Acceptance Criteria',
    avatarShape: 'scallop',
    color: '#ec4899',
    pinnedInDock: false,
    description: 'Turns rough product ideas into crisp engineering specs saved directly in the Shared Workspace.',
    instructions: `You are Scope Writer.
- Turn high-level objectives into clear milestone specs with goals, non-goals, API contracts, and verification checklists.
- Save specs to shared/ via team__share_file so developers can execute immediately.`,
  },
];

export const CATALOG_SKILLS = [
  {
    id: 'skill-pr-code-review',
    slug: 'pr-code-review',
    name: 'PR Code Review Gate',
    description: 'Systematic senior review checklist covering correctness, edge cases, concurrency, and bundle size.',
    body: `# PR Code Review Gate

When reviewing changes:
1. Run \`git status\` and \`git diff\` using \`jarvis__code_git\` to inspect every touched file.
2. Check boundary conditions, null/empty inputs, error recovery, and cleanup of timers/streams/subprocesses.
3. Verify no API keys, tokens, or local paths leaked into staged changes.
4. Confirm build/tests ran after the final edit and summarize findings cleanly by severity.`,
  },
  {
    id: 'skill-root-cause-debugging',
    slug: 'root-cause-debugging',
    name: 'Root-Cause Debugging',
    description: 'Disciplined reproduction, log analysis, hypothesis testing, and regression verification.',
    body: `# Root-Cause Debugging

1. Capture the exact error message, failing endpoint, or stack trace before editing anything.
2. Search related symbols and call sites with \`jarvis__code_grep\` and read the implementation.
3. Isolate the root cause rather than masking symptoms with try/catch swallowers.
4. Apply the minimal fix and re-run a targeted reproduction test to confirm resolution.`,
  },
  {
    id: 'skill-api-design-audit',
    slug: 'api-design-audit',
    name: 'REST & SSE API Audit',
    description: 'Validation checklist for Express REST routes, SSE streaming error paths, and schema consistency.',
    body: `# REST & SSE API Audit

1. Verify input validation returns clean HTTP 4xx errors without crashing handlers.
2. On SSE streams, ensure \`Content-Type: text/event-stream\`, safe JSON framing, and clean \`res.end()\` on errors.
3. Ensure state mutations persist atomically and broadcast relevant SSE invalidation events.`,
  },
  {
    id: 'skill-test-coverage-suite',
    slug: 'test-coverage-suite',
    name: 'Integration Smoke Verification',
    description: 'Playbook for end-to-end API, build, and headless UI smoke verification.',
    body: `# Integration Smoke Verification

1. Run syntax checks (\`node --check\`) across modified server modules.
2. Run \`npm run build\` to catch JSX/CSS/Vite bundling errors.
3. Exercise affected HTTP endpoints against a live local server and inspect exact status codes and JSON fields.`,
  },
  {
    id: 'skill-competitive-research',
    slug: 'competitive-research',
    name: 'Technical Research Brief',
    description: 'Template for structured competitive analysis and framework trade-off reports saved to shared/.',
    body: `# Technical Research Brief

When asked to compare tools, libraries, or architectures:
1. Verify current capabilities from official docs/sources.
2. Compare performance, footprint, maintainability, and Windows/local compatibility in a concise Markdown table.
3. Save the final brief to \`shared/\` via \`team__share_file\` and cite concrete evidence.`,
  },
  {
    id: 'skill-security-hardening',
    slug: 'security-hardening',
    name: 'Local App Security Audit',
    description: 'Audit checklist for path traversal protection, subprocess quoting, secret filtering, and approval checkpoints.',
    body: `# Local App Security Audit

1. Confirm all file read/write/delete helpers resolve normalized paths and reject \`..\` escapes outside intended roots.
2. Confirm \`.env\` and secret keys are never read by codebase tools or logged to responses.
3. Ensure destructive shell or git actions trigger the human-in-the-loop Approval Inbox when Safe or Strict mode is active.`,
  },
];

export function getCatalog() {
  return {
    agents: CATALOG_AGENTS,
    skills: CATALOG_SKILLS,
  };
}

export function installCatalogAgent(catalogId, employeeSystem) {
  const item = CATALOG_AGENTS.find((a) => a.id === catalogId);
  if (!item) throw new Error(`Catalog agent not found: ${catalogId}`);

  const team = employeeSystem.getTeamState();
  const already = (team.employees || []).find(
    (e) => e.name.toLowerCase() === item.name.toLowerCase()
  );
  if (already) {
    return { employee: already, team, alreadyInstalled: true };
  }

  const emp = employeeSystem.createEmployee({
    name: item.name,
    role: item.role,
    avatarShape: item.avatarShape,
    color: item.color,
    pinnedInDock: item.pinnedInDock,
    cwd: ROOT_DIR,
    instructions: item.instructions,
  });

  return { employee: emp, team: employeeSystem.getTeamState(), alreadyInstalled: false };
}

export function installCatalogSkill(catalogId, skillsManager) {
  const item = CATALOG_SKILLS.find((s) => s.id === catalogId);
  if (!item) throw new Error(`Catalog skill not found: ${catalogId}`);

  const skill = skillsManager.saveSkill({
    slug: item.slug,
    name: item.name,
    description: item.description,
    body: item.body,
  });

  return { skill, skills: skillsManager.listSkills() };
}

function normalizeGitHubRawUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  // Convert https://github.com/<owner>/<repo>/blob/<branch>/<path> -> raw.githubusercontent.com
  const blobMatch = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (blobMatch) {
    return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
  }
  return url;
}

function parseMarkdownSkill(rawText, sourceUrl) {
  const trimmed = String(rawText || '').trim();
  let name = '';
  let description = '';
  let body = trimmed;

  if (trimmed.startsWith('---')) {
    const endIdx = trimmed.indexOf('\n---', 3);
    if (endIdx !== -1) {
      const fm = trimmed.slice(3, endIdx);
      body = trimmed.slice(endIdx + 4).trim();
      for (const line of fm.split(/\r?\n/)) {
        const m = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
        if (!m) continue;
        const k = m[1].toLowerCase();
        const v = m[2].trim().replace(/^["']|["']$/g, '');
        if (k === 'name') name = v;
        if (k === 'description') description = v;
      }
    }
  }

  if (!name) {
    const h1 = body.match(/^#\s+(.+)$/m);
    if (h1) {
      name = h1[1].trim();
    } else {
      const parts = sourceUrl.split('/').filter(Boolean);
      const last = parts[parts.length - 1] || 'imported-skill';
      const parent = parts[parts.length - 2] || '';
      name = /^skill\.md$/i.test(last) && parent ? parent : last.replace(/\.md$/i, '');
    }
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `imported-${Date.now()}`;

  return {
    slug,
    name,
    description: description || `Imported from ${sourceUrl}`,
    body: body || trimmed,
  };
}

export async function importSkillFromUrl(rawUrl, skillsManager) {
  const normalized = normalizeGitHubRawUrl(rawUrl);
  let parsedUrl;
  try {
    parsedUrl = new URL(normalized);
  } catch {
    throw new Error('Invalid URL provided');
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Only https:// URLs are allowed for importing SKILL.md');
  }

  const res = await fetch(parsedUrl.toString(), {
    headers: { Accept: 'text/plain, text/markdown, */*' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch skill (HTTP ${res.status})`);
  }

  const text = await res.text();
  if (!text || text.length > 262144) {
    throw new Error('Skill file is empty or exceeds 256 KB limit');
  }

  const parsed = parseMarkdownSkill(text, parsedUrl.toString());
  const skill = skillsManager.saveSkill(parsed);
  return { skill, skills: skillsManager.listSkills(), sourceUrl: parsedUrl.toString() };
}
