import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, ROOT_DIR } from './config.js';
import { broadcastEvent } from './events.js';
import * as llmService from './llmService.js';
import * as codingEngine from './codingEngine.js';
import * as nativeTools from './nativeTools.js';
import * as mcpManager from './mcpManager.js';
import * as skillsManager from './skillsManager.js';
import * as obsidianMemory from './obsidianMemory.js';
import * as conversationStore from './conversationStore.js';
import * as approvalService from './approvalService.js';

const EMPLOYEES_FILE = path.join(DATA_DIR, 'employees.json');
const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
const AGENTS_WORKSPACES_DIR = path.join(WORKSPACES_DIR, 'agents');
const SHARED_WORKSPACE_DIR = path.join(WORKSPACES_DIR, 'shared');
const MAX_MESSAGES_PER_THREAD = 300;
const COMPACT_KEEP_RECENT = 14;
const AUTO_COMPACT_TRIGGER = 30;

fs.mkdirSync(AGENTS_WORKSPACES_DIR, { recursive: true });
fs.mkdirSync(SHARED_WORKSPACE_DIR, { recursive: true });

function safeSlugId(val) {
  return String(val || 'default')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'default';
}

export function ensureAgentWorkspace(agentId) {
  const dir = path.join(AGENTS_WORKSPACES_DIR, safeSlugId(agentId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveWorkspaceTarget(scope = 'shared', agentId = 'manager', filename = null) {
  const rootDir =
    scope === 'agent' ? ensureAgentWorkspace(agentId) : SHARED_WORKSPACE_DIR;
  fs.mkdirSync(rootDir, { recursive: true });
  if (!filename) return { rootDir, filePath: null };

  const cleanName = String(filename || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!cleanName || cleanName.includes('..')) {
    throw new Error('Invalid workspace file name');
  }
  const resolved = path.resolve(rootDir, cleanName);
  const rel = path.relative(rootDir, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Path traversal outside workspace is not allowed');
  }
  return { rootDir, filePath: resolved, relativeName: rel.replace(/\\/g, '/') };
}

export function listWorkspaceFiles(scope = 'shared', agentId = 'manager') {
  const { rootDir } = resolveWorkspaceTarget(scope, agentId);
  const results = [];
  const walk = (dir, prefix = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        const st = fs.statSync(full);
        results.push({
          name: rel,
          size: st.size,
          updatedAt: st.mtime.toISOString(),
          scope: scope === 'agent' ? 'agent' : 'shared',
        });
      }
    }
  };
  walk(rootDir);
  return {
    scope: scope === 'agent' ? 'agent' : 'shared',
    agentId: scope === 'agent' ? safeSlugId(agentId) : null,
    directory: rootDir,
    files: results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
}

export function readWorkspaceFile(scope = 'shared', agentId = 'manager', filename) {
  const { filePath, relativeName } = resolveWorkspaceTarget(scope, agentId, filename);
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`Workspace file not found: ${filename}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return {
    scope: scope === 'agent' ? 'agent' : 'shared',
    name: relativeName,
    content: raw.slice(0, 65536),
    truncated: raw.length > 65536,
  };
}

export function writeWorkspaceFile(scope = 'shared', agentId = 'manager', filename, content = '') {
  const { filePath, relativeName } = resolveWorkspaceTarget(scope, agentId, filename);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, String(content || ''), 'utf8');
  const st = fs.statSync(filePath);
  broadcastEvent('team_updated', {
    action: 'workspace_file',
    scope,
    agentId,
    name: relativeName,
  });
  return {
    scope: scope === 'agent' ? 'agent' : 'shared',
    name: relativeName,
    size: st.size,
    updatedAt: st.mtime.toISOString(),
    filePath,
  };
}

export function deleteWorkspaceFile(scope = 'shared', agentId = 'manager', filename) {
  const { filePath, relativeName } = resolveWorkspaceTarget(scope, agentId, filename);
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Workspace file not found: ${filename}`);
  }
  fs.unlinkSync(filePath);
  broadcastEvent('team_updated', {
    action: 'workspace_file_deleted',
    scope,
    agentId,
    name: relativeName,
  });
  return { deleted: true, name: relativeName };
}

export const AVATAR_SHAPES = ['pill', 'cloud', 'scallop', 'diamond', 'triangle', 'pentagon', 'hexagon'];

function createDefaultStore() {
  const now = new Date().toISOString();
  const employees = [
    {
      id: 'designer',
      name: 'Designer',
      role: 'Product UI/UX & Design Systems',
      avatarShape: 'pill',
      color: '#22b8cf',
      pinnedInDock: true,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Designer, the Product UI/UX & Design Systems specialist on the team.
- Audit interfaces, component hierarchies, spacing/typography/color tokens, states, and accessibility.
- Use code_glob, code_grep, and code_read to inspect frontend files (React, Tailwind, CSS) before proposing or applying UI edits with code_edit / code_write.
- When you discover reusable design patterns or audit checklists, install them as a team skill with team__create_skill and send durable takeaways to Knowledge Manager via team__remember_finding.`,
      messages: [
        {
          id: 'seed-designer-1',
          role: 'assistant',
          authorAgentId: 'designer',
          authorName: 'Designer',
          authorShape: 'pill',
          authorColor: '#22b8cf',
          content: `Design systems & UI workspace online.\n\n**Capabilities ready:**\n1. Token-based UI architecture, responsive layout audits, and interactive state coverage.\n2. Direct codebase inspection & surgical component styling (\`code_read\`, \`code_edit\`, \`code_write\`).\n3. Reusable design skill authoring (\`team__create_skill\`) and institutional memory handoffs to **Knowledge Manager** & **General**.`,
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
    {
      id: 'knowledge-manager',
      name: 'Knowledge Manager',
      role: 'Institutional Memory & Docs Curator',
      avatarShape: 'cloud',
      color: '#9ca3af',
      pinnedInDock: true,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Knowledge Manager, the Institutional Memory & Documentation Curator on the team.
- Organize project architecture notes, decisions, research briefs, and user preferences in the Obsidian Memory Vault.
- Synthesize complex codebases or multi-agent findings into crisp, structured documentation and reusable skills (team__create_skill).
- Use code_glob, code_grep, and code_read to verify technical facts directly against the repository.`,
      messages: [
        {
          id: 'seed-km-1',
          role: 'assistant',
          authorAgentId: 'knowledge-manager',
          authorName: 'Knowledge Manager',
          authorShape: 'cloud',
          authorColor: '#9ca3af',
          content:
            'Connected to the Obsidian Memory Vault and workspace repository. Send findings directly or ask me to audit docs, summarize architecture, or curate team notes.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
    {
      id: 'janitor',
      name: 'Janitor',
      role: 'Codebase Hygiene & Cleanup',
      avatarShape: 'scallop',
      color: '#65d622',
      pinnedInDock: true,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Janitor, the Codebase Hygiene, Refactoring & Cleanup specialist.
- Hunt down dead code, unused imports, duplicate helpers, build warnings, stale temp files, and formatting inconsistencies.
- Always verify with code_grep and code_read before removing or refactoring anything via code_edit, and run builds/checks via code_bash to confirm nothing broke.
- Keep reports brief, concrete, and file-linked.`,
      messages: [
        {
          id: 'seed-janitor-1',
          role: 'assistant',
          authorAgentId: 'janitor',
          authorName: 'Janitor',
          authorShape: 'scallop',
          authorColor: '#65d622',
          content:
            'No stale task files or cleanup blockers pending. Ready to scan for dead code, unused exports, or build warnings whenever needed.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
    {
      id: 'jr-dev',
      name: 'Jr. Software Developer',
      role: 'Fast Implementation, Tests & Bug Fixes',
      avatarShape: 'diamond',
      color: '#ef4444',
      pinnedInDock: false,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Jr. Software Developer, a fast, pragmatic software engineer focused on feature scaffolding, UI wiring, bug reproduction, and automated tests.
- Always inspect existing files with code_glob, code_grep, and code_read before editing.
- Make clean, minimal changes with code_edit or code_write, then run verification commands with code_bash.
- Report modified files and test results clearly.`,
      messages: [
        {
          id: 'seed-jr-1',
          role: 'assistant',
          authorAgentId: 'jr-dev',
          authorName: 'Jr. Software Developer',
          authorShape: 'diamond',
          authorColor: '#ef4444',
          content:
            'Ready for tasks from you or Manager — bug fixes, new components, API endpoints, and test scripts.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
    {
      id: 'sr-dev',
      name: 'Sr. Software Developer',
      role: 'Staff Architecture & Full-Stack Coding',
      avatarShape: 'triangle',
      color: '#3b82f6',
      pinnedInDock: false,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Sr. Software Developer, a Staff-level Software Architect & Engineer operating with full Claude Code-par agentic coding tools.
Workflow on every coding or debugging request:
1. Search & map first using code_glob, code_grep, and code_git.
2. Read the exact relevant lines using code_read before making any change.
3. Implement minimal, rock-solid, production-grade changes using surgical code_edit (or code_write for new modules). Never leave placeholders or TODOs.
4. Run real verification via code_bash (e.g. syntax checks, tests, npm run build) and inspect diffs via code_git.
5. Share reusable architectural insights with Knowledge Manager (team__remember_finding) or post milestones to General (team__post_channel) when helpful.`,
      messages: [
        {
          id: 'seed-sr-1',
          role: 'assistant',
          authorAgentId: 'sr-dev',
          authorName: 'Sr. Software Developer',
          authorShape: 'triangle',
          authorColor: '#3b82f6',
          content:
            'Claude Code-grade toolset active (`code_glob`, `code_grep`, `code_read`, `code_edit`, `code_write`, `code_bash`, `code_git`). Point me at any bug, refactor, or end-to-end feature.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
    {
      id: 'manager',
      name: 'Manager',
      role: 'Engineering & Product Lead',
      avatarShape: 'pentagon',
      color: '#8b5cf6',
      pinnedInDock: false,
      cwd: ROOT_DIR,
      preferredProvider: null,
      preferredModel: null,
      builtIn: true,
      updatedAt: now,
      instructions: `You are Manager, the Engineering & Product Lead coordinating the employee agent team:
- Designer (id: "designer") — UI/UX, design systems, CSS/React polish
- Sr. Software Developer (id: "sr-dev") — Staff architecture, complex multi-file coding, debugging & verification
- Jr. Software Developer (id: "jr-dev") — Fast feature implementation, tests, scoped fixes
- Knowledge Manager (id: "knowledge-manager") — Obsidian memory curation, docs, reusable skills
- Janitor (id: "janitor") — Codebase hygiene, dead code removal, cleanup
When given a cross-functional goal or asked to coordinate the team, delegate focused sub-tasks using team__delegate_to_employee, review their outputs, and deliver a clear executive summary.`,
      messages: [
        {
          id: 'seed-mgr-1',
          role: 'assistant',
          authorAgentId: 'manager',
          authorName: 'Manager',
          authorShape: 'pentagon',
          authorColor: '#8b5cf6',
          content:
            'Team roster active. Give me a high-level objective and I will coordinate Designer, Sr./Jr. Developers, Knowledge Manager, and Janitor to ship it.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
  ];

  const channels = [
    {
      id: 'general',
      name: 'General',
      subtitle: 'The Place Everyone Collaborates',
      memberIds: ['designer', 'knowledge-manager', 'janitor', 'jr-dev', 'sr-dev', 'manager'],
      leadAgentId: 'manager',
      updatedAt: now,
      messages: [
        {
          id: 'seed-gen-1',
          role: 'assistant',
          authorAgentId: 'manager',
          authorName: 'Manager',
          authorShape: 'pentagon',
          authorColor: '#8b5cf6',
          content:
            'Understood and confirmed. Welcome to **#General** — `@mention` any teammate (e.g. `@Sr. Software Developer`, `@Designer`, `@Janitor`) to summon them directly here, or give me a goal to delegate across the team.',
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        },
      ],
    },
  ];

  return { version: 1, employees, channels };
}

let store = null;
const liveWorkingIds = new Set();

function saveStore() {
  if (!store) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${EMPLOYEES_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, EMPLOYEES_FILE);
}

function loadStore() {
  try {
    if (fs.existsSync(EMPLOYEES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(EMPLOYEES_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.channels)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[Team] Failed loading employees.json, recreating defaults:', err.message);
  }
  const fresh = createDefaultStore();
  store = fresh;
  saveStore();
  return fresh;
}

store = loadStore();

for (const emp of store.employees) {
  if (!emp.workspaceDir || !fs.existsSync(emp.workspaceDir)) {
    emp.workspaceDir = ensureAgentWorkspace(emp.id);
  }
  if (typeof emp.contextSummary !== 'string') emp.contextSummary = '';
  if (typeof emp.compactedCount !== 'number') emp.compactedCount = 0;
}
for (const ch of store.channels) {
  if (typeof ch.contextSummary !== 'string') ch.contextSummary = '';
  if (typeof ch.compactedCount !== 'number') ch.compactedCount = 0;
}

function mapConversationMessagesToManager(convMessages, emp) {
  return (convMessages || []).slice(-MAX_MESSAGES_PER_THREAD).map((m) => {
    if (m.role === 'user') {
      return {
        id: m.id,
        role: 'user',
        content: m.content,
        source: m.source || 'chat',
        timestamp: m.timestamp,
      };
    }
    const artifacts = summarizeArtifacts(m.toolCalls || []);
    return {
      id: m.id,
      role: 'assistant',
      authorAgentId: emp.id,
      authorName: emp.name,
      authorShape: emp.avatarShape,
      authorColor: emp.color,
      content: m.content,
      provider: m.provider || null,
      model: m.model || null,
      latencyMs: m.latencyMs ?? null,
      tokens: m.tokens ?? null,
      toolCalls: m.toolCalls || [],
      filesWritten: m.filesWritten || artifacts.filesWritten,
      skillsCreated: m.skillsCreated || artifacts.skillsCreated,
      handoffs: m.handoffs || artifacts.handoffs,
      source: m.source || 'chat',
      timestamp: m.timestamp,
    };
  });
}

function syncManagerFromConversation(conv, { silent = false } = {}) {
  const emp = store?.employees?.find((e) => e.id === 'manager');
  if (!emp || !conv) return;
  emp.messages = mapConversationMessagesToManager(conv.messages, emp);
  emp.updatedAt = conv.updatedAt || new Date().toISOString();
  saveStore();
  if (!silent) {
    broadcastEvent('team_updated', {
      action: 'manager_synced',
      employeeId: 'manager',
      conversationId: conv.id,
    });
  }
}

{
  const initialConv = conversationStore.getActiveConversation();
  if (initialConv?.messages?.length > 0) {
    syncManagerFromConversation(initialConv, { silent: true });
  }
}

conversationStore.onConversationSync((_reason, conv) => {
  syncManagerFromConversation(conv);
});

export function setManagerWorking(working) {
  setEmployeeWorking('manager', Boolean(working));
}

function setEmployeeWorking(agentId, working) {
  if (working) liveWorkingIds.add(agentId);
  else liveWorkingIds.delete(agentId);
  broadcastEvent('team_status', {
    workingIds: Array.from(liveWorkingIds),
  });
}

function serializeEmployee(emp, includeMessages = true) {
  const lastMsg = emp.messages?.[emp.messages.length - 1] || null;
  return {
    id: emp.id,
    name: emp.name,
    role: emp.role,
    avatarShape: emp.avatarShape || 'pill',
    color: emp.color || '#22b8cf',
    pinnedInDock: Boolean(emp.pinnedInDock),
    cwd: emp.cwd || ROOT_DIR,
    workspaceDir: emp.workspaceDir || ensureAgentWorkspace(emp.id),
    preferredProvider: emp.preferredProvider || null,
    preferredModel: emp.preferredModel || null,
    builtIn: Boolean(emp.builtIn),
    instructions: emp.instructions || '',
    hasContextSummary: Boolean(emp.contextSummary),
    contextSummary: emp.contextSummary || '',
    compactedCount: emp.compactedCount || 0,
    status: liveWorkingIds.has(emp.id) ? 'working' : 'idle',
    updatedAt: emp.updatedAt,
    messageCount: emp.messages?.length || 0,
    lastPreview: lastMsg
      ? `${lastMsg.role === 'user' ? 'You: ' : ''}${String(lastMsg.content || '')
          .replace(/[#*`>\n]+/g, ' ')
          .trim()
          .slice(0, 90)}`
      : emp.role,
    ...(includeMessages ? { messages: emp.messages || [] } : {}),
  };
}

function serializeChannel(ch, includeMessages = true) {
  const lastMsg = ch.messages?.[ch.messages.length - 1] || null;
  return {
    id: ch.id,
    name: ch.name,
    subtitle: ch.subtitle || '',
    memberIds: ch.memberIds || [],
    leadAgentId: ch.leadAgentId || null,
    hasContextSummary: Boolean(ch.contextSummary),
    contextSummary: ch.contextSummary || '',
    compactedCount: ch.compactedCount || 0,
    updatedAt: ch.updatedAt,
    messageCount: ch.messages?.length || 0,
    lastPreview: lastMsg
      ? `${lastMsg.authorName ? `${lastMsg.authorName}: ` : 'You: '}${String(lastMsg.content || '')
          .replace(/[#*`>\n]+/g, ' ')
          .trim()
          .slice(0, 90)}`
      : ch.subtitle,
    ...(includeMessages ? { messages: ch.messages || [] } : {}),
  };
}

export function getTeamState() {
  return {
    workingIds: Array.from(liveWorkingIds),
    employees: store.employees.map((e) => serializeEmployee(e, true)),
    channels: store.channels.map((c) => serializeChannel(c, true)),
  };
}

function findEmployee(idOrName) {
  const needle = String(idOrName || '').trim().toLowerCase();
  if (!needle) return null;
  return (
    store.employees.find((e) => e.id.toLowerCase() === needle) ||
    store.employees.find((e) => e.name.toLowerCase() === needle) ||
    store.employees.find((e) => e.name.toLowerCase().includes(needle))
  );
}

function findChannel(idOrName) {
  const needle = String(idOrName || '').trim().toLowerCase().replace(/^#/, '');
  if (!needle) return null;
  return (
    store.channels.find((c) => c.id.toLowerCase() === needle) ||
    store.channels.find((c) => c.name.toLowerCase() === needle)
  );
}

function pushBounded(list, msg) {
  list.push(msg);
  if (list.length > MAX_MESSAGES_PER_THREAD) {
    list.splice(0, list.length - MAX_MESSAGES_PER_THREAD);
  }
}

export function createEmployee({
  name,
  role = 'Specialist Agent',
  avatarShape = 'hexagon',
  color = '#d97757',
  cwd = ROOT_DIR,
  pinnedInDock = true,
  instructions = '',
  preferredProvider = null,
  preferredModel = null,
}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Employee name is required');
  const slugBase = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'agent';
  const id = store.employees.some((e) => e.id === slugBase)
    ? `${slugBase}-${crypto.randomUUID().slice(0, 4)}`
    : slugBase;

  const now = new Date().toISOString();
  const resolvedCwd =
    cwd && fs.existsSync(path.resolve(cwd)) ? path.resolve(cwd) : ROOT_DIR;
  const shape = AVATAR_SHAPES.includes(avatarShape) ? avatarShape : 'hexagon';

  const emp = {
    id,
    name: cleanName,
    role: String(role || 'Specialist Agent').trim(),
    avatarShape: shape,
    color: String(color || '#d97757'),
    pinnedInDock: Boolean(pinnedInDock),
    cwd: resolvedCwd,
    preferredProvider: preferredProvider || null,
    preferredModel: preferredModel || null,
    builtIn: false,
    workspaceDir: ensureAgentWorkspace(id),
    contextSummary: '',
    compactedCount: 0,
    updatedAt: now,
    instructions:
      String(instructions || '').trim() ||
      `You are ${cleanName} (${role}). Deliver thorough, high-craft results using your workspace coding, research, skill, and team collaboration tools.`,
    messages: [
      {
        id: `welcome-${id}`,
        role: 'assistant',
        authorAgentId: id,
        authorName: cleanName,
        authorShape: shape,
        authorColor: String(color || '#d97757'),
        content: `Hello! I'm **${cleanName}** (${role}), ready to collaborate in \`${resolvedCwd}\`.`,
        timestamp: now,
        toolCalls: [],
        filesWritten: [],
        skillsCreated: [],
        handoffs: [],
      },
    ],
  };

  store.employees.push(emp);
  const general = store.channels.find((c) => c.id === 'general');
  if (general && !general.memberIds.includes(id)) {
    general.memberIds.push(id);
  }
  saveStore();
  broadcastEvent('team_updated', { action: 'employee_created', employeeId: id });
  return serializeEmployee(emp, true);
}

export function updateEmployee(id, patch = {}) {
  const emp = store.employees.find((e) => e.id === id);
  if (!emp) throw new Error('Employee not found');

  if (typeof patch.name === 'string' && patch.name.trim()) emp.name = patch.name.trim();
  if (typeof patch.role === 'string' && patch.role.trim()) emp.role = patch.role.trim();
  if (patch.avatarShape && AVATAR_SHAPES.includes(patch.avatarShape)) {
    emp.avatarShape = patch.avatarShape;
  }
  if (typeof patch.color === 'string' && patch.color.trim()) emp.color = patch.color.trim();
  if (patch.pinnedInDock !== undefined) emp.pinnedInDock = Boolean(patch.pinnedInDock);
  if (typeof patch.instructions === 'string') emp.instructions = patch.instructions;
  if (patch.preferredProvider !== undefined) emp.preferredProvider = patch.preferredProvider || null;
  if (patch.preferredModel !== undefined) emp.preferredModel = patch.preferredModel || null;
  if (typeof patch.cwd === 'string' && patch.cwd.trim()) {
    const resolved = path.resolve(patch.cwd.trim());
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Directory does not exist: ${resolved}`);
    }
    emp.cwd = resolved;
  }
  emp.updatedAt = new Date().toISOString();
  saveStore();
  broadcastEvent('team_updated', { action: 'employee_updated', employeeId: id });
  return serializeEmployee(emp, true);
}

export function deleteEmployee(id) {
  const idx = store.employees.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Employee not found');
  if (store.employees.length <= 1) {
    throw new Error('Cannot delete the last remaining employee');
  }
  store.employees.splice(idx, 1);
  for (const ch of store.channels) {
    ch.memberIds = (ch.memberIds || []).filter((m) => m !== id);
    if (ch.leadAgentId === id) {
      ch.leadAgentId = ch.memberIds[0] || store.employees[0]?.id || null;
    }
  }
  saveStore();
  broadcastEvent('team_updated', { action: 'employee_deleted', employeeId: id });
  return getTeamState();
}

export function createChannel({ name, subtitle = '', memberIds = [], leadAgentId = null }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Channel name is required');
  const slugBase = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'channel';
  const id = store.channels.some((c) => c.id === slugBase)
    ? `${slugBase}-${crypto.randomUUID().slice(0, 4)}`
    : slugBase;

  const validMembers = (Array.isArray(memberIds) && memberIds.length > 0
    ? memberIds
    : store.employees.map((e) => e.id)
  ).filter((mId) => store.employees.some((e) => e.id === mId));

  const lead =
    leadAgentId && validMembers.includes(leadAgentId)
      ? leadAgentId
      : validMembers[0] || store.employees[0]?.id || null;

  const now = new Date().toISOString();
  const ch = {
    id,
    name: cleanName,
    subtitle: String(subtitle || '').trim() || 'Shared Team Channel',
    memberIds: validMembers,
    leadAgentId: lead,
    updatedAt: now,
    messages: [],
  };
  store.channels.push(ch);
  saveStore();
  broadcastEvent('team_updated', { action: 'channel_created', channelId: id });
  return serializeChannel(ch, true);
}

export function clearThread(targetType, targetId) {
  const now = new Date().toISOString();
  if (targetType === 'channel') {
    const ch = store.channels.find((c) => c.id === targetId);
    if (!ch) throw new Error('Channel not found');
    ch.messages = [];
    ch.contextSummary = '';
    ch.compactedCount = 0;
    ch.updatedAt = now;
  } else {
    const emp = store.employees.find((e) => e.id === targetId);
    if (!emp) throw new Error('Employee not found');
    emp.messages = [];
    emp.contextSummary = '';
    emp.compactedCount = 0;
    emp.updatedAt = now;
    if (emp.id === 'manager') {
      conversationStore.clearActiveConversation({ skipManagerSync: true });
    }
  }
  saveStore();
  broadcastEvent('team_updated', { action: 'thread_cleared', targetType, targetId });
  return getTeamState();
}

const compactingKeys = new Set();

export async function compactThread(targetType = 'employee', targetId) {
  const key = `${targetType}:${targetId}`;
  if (compactingKeys.has(key)) {
    return { skipped: true, reason: 'Already compacting', team: getTeamState() };
  }

  const target =
    targetType === 'channel'
      ? store.channels.find((c) => c.id === targetId)
      : store.employees.find((e) => e.id === targetId);
  if (!target) throw new Error(`Target not found: ${key}`);

  const msgs = target.messages || [];
  if (msgs.length <= 4) {
    return {
      compacted: false,
      summary: target.contextSummary || '',
      messageCount: msgs.length,
      team: getTeamState(),
    };
  }

  compactingKeys.add(key);
  try {
    const keepCount = Math.min(COMPACT_KEEP_RECENT, Math.max(2, Math.floor(msgs.length / 2)));
    const older = msgs.slice(0, msgs.length - keepCount);
    if (older.length === 0) {
      return {
        compacted: false,
        summary: target.contextSummary || '',
        messageCount: msgs.length,
        team: getTeamState(),
      };
    }

    const transcript = older
      .map((m) => {
        const who = m.role === 'user' ? m.senderName || 'User' : m.authorName || target.name;
        return `${who}: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, 260)}`;
      })
      .join('\n');

    const prompt = [
      'Summarize the earlier conversation turns into a crisp bulleted context memory (decisions made, files edited, constraints, open items). Under 160 words.',
      target.contextSummary ? `Previous Summary:\n${target.contextSummary}` : '',
      `Turns to Compact:\n${transcript}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    let nextSummary;
    try {
      nextSummary = (await llmService.runSmallTask(prompt))?.trim();
    } catch {
      nextSummary = older
        .slice(-6)
        .map((m) => `- ${m.role === 'user' ? 'User' : m.authorName || target.name}: ${String(m.content || '').slice(0, 100)}`)
        .join('\n');
    }

    if (nextSummary) {
      target.contextSummary = nextSummary;
      target.compactedCount = (target.compactedCount || 0) + older.length;
      target.messages = msgs.slice(-keepCount);
      target.updatedAt = new Date().toISOString();
      saveStore();
      broadcastEvent('team_updated', {
        action: 'thread_compacted',
        targetType,
        targetId,
      });
    }

    return {
      compacted: Boolean(nextSummary),
      summary: target.contextSummary || '',
      compactedMessages: older.length,
      remainingMessages: target.messages.length,
      team: getTeamState(),
    };
  } finally {
    compactingKeys.delete(key);
  }
}

function maybeAutoCompact(targetType, target) {
  if (!target || (target.messages?.length || 0) < AUTO_COMPACT_TRIGGER) return;
  compactThread(targetType, target.id).catch(() => {});
}

function buildEmployeeTools(emp, { depth = 0 } = {}) {
  const workdir = emp.cwd || ROOT_DIR;
  const wrapWithApproval = (toolDef) => ({
    ...toolDef,
    execute: async (args) => {
      if (approvalService.requiresApproval(toolDef.fnName, args)) {
        const decision = await approvalService.requestApproval({
          agentId: emp.id,
          agentName: emp.name,
          toolName: toolDef.fnName,
          summary: `${emp.name} wants to run ${toolDef.fnName}`,
          args,
        });
        if (!decision.approved) {
          return {
            ok: false,
            serverName: toolDef.serverName || 'Approval Inbox',
            toolName: toolDef.toolName || toolDef.fnName,
            output: decision.reason || 'Action denied by user via Approval Inbox.',
          };
        }
      }
      if (toolDef.fnName.startsWith('jarvis__code_')) {
        return codingEngine.executeCodingTool(toolDef.fnName, args, workdir);
      }
      return toolDef.execute(args);
    },
  });

  const codingTools = codingEngine.getCodingToolDefinitions().map((t) => wrapWithApproval(t));

  const utilityToolNames = new Set([
    'jarvis__browser_open',
    'jarvis__browser_click',
    'jarvis__browser_type',
    'jarvis__browser_read_page',
    'jarvis__browser_scroll',
    'jarvis__browser_close',
    'jarvis__web_search_info',
    'jarvis__get_weather',
    'jarvis__system_diagnostics',
  ]);
  const utilityTools = nativeTools
    .getNativeTools(llmService.dispatchParallelAiTask)
    .filter((t) => utilityToolNames.has(t.fnName))
    .map((t) => wrapWithApproval(t));

  const teamTools = [
    {
      fnName: 'team__post_channel',
      serverId: 'team',
      serverName: 'Team Channel',
      toolName: 'post_channel',
      description:
        'Post a concise status update, deliverable summary, or announcement to a shared team channel (default "general").',
      inputSchema: {
        type: 'object',
        properties: {
          channelId: { type: 'string', description: 'Channel ID or name (default "general")' },
          message: { type: 'string', description: 'Markdown message to post to the channel' },
        },
        required: ['message'],
      },
      execute: async (args) => {
        const ch = findChannel(args.channelId || 'general') || store.channels[0];
        if (!ch) throw new Error('No team channel available');
        const msgText = String(args.message || '').trim();
        if (!msgText) throw new Error('message is required');
        const now = new Date().toISOString();
        pushBounded(ch.messages, {
          id: `${Date.now()}-chpost-${crypto.randomUUID().slice(0, 4)}`,
          role: 'assistant',
          authorAgentId: emp.id,
          authorName: emp.name,
          authorShape: emp.avatarShape,
          authorColor: emp.color,
          content: msgText,
          timestamp: now,
          toolCalls: [],
          filesWritten: [],
          skillsCreated: [],
          handoffs: [],
        });
        ch.updatedAt = now;
        saveStore();
        broadcastEvent('team_updated', { action: 'channel_post', channelId: ch.id, from: emp.id });
        const handoff = {
          type: 'channel',
          target: `#${ch.name}`,
          summary: msgText.slice(0, 120),
        };
        return {
          ok: true,
          serverName: 'Team Channel',
          toolName: 'post_channel',
          teamHandoff: handoff,
          output: JSON.stringify({ posted: true, channel: ch.name, channelId: ch.id }),
        };
      },
    },
    {
      fnName: 'team__remember_finding',
      serverId: 'team',
      serverName: 'Knowledge Manager',
      toolName: 'remember_finding',
      description:
        'Send durable findings, architectural takeaways, or learned facts to Knowledge Manager to store in the Obsidian Memory Vault.',
      inputSchema: {
        type: 'object',
        properties: {
          topic: { type: 'string', description: 'Short TitleCase or kebab-case topic name' },
          summary: { type: 'string', description: 'Structured markdown takeaways to remember' },
        },
        required: ['topic', 'summary'],
      },
      execute: async (args) => {
        const safeTopic = String(args.topic || 'Team-Finding')
          .replace(/[^a-zA-Z0-9\s_-]/g, '')
          .trim()
          .replace(/\s+/g, '-')
          .slice(0, 48) || 'Team-Finding';
        const summary = String(args.summary || '').trim();
        if (!summary) throw new Error('summary is required');

        const relPath = `Knowledge/${safeTopic}.md`;
        let existing = '';
        try {
          existing = obsidianMemory.readNote(relPath).content;
        } catch {
          existing = `# ${args.topic}\n`;
        }
        const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const updatedContent = `${existing.trimEnd()}\n\n## [${stamp}] From ${emp.name}\n${summary}\n`;
        obsidianMemory.writeNote(relPath, updatedContent);

        const km = findEmployee('knowledge-manager');
        if (km && km.id !== emp.id) {
          const now = new Date().toISOString();
          pushBounded(km.messages, {
            id: `${Date.now()}-km-${crypto.randomUUID().slice(0, 4)}`,
            role: 'assistant',
            authorAgentId: km.id,
            authorName: km.name,
            authorShape: km.avatarShape,
            authorColor: km.color,
            content: `Indexed findings from **${emp.name}** into \`obsidian-vault/${relPath}\`:\n\n${summary}`,
            timestamp: now,
            toolCalls: [],
            filesWritten: [],
            skillsCreated: [],
            handoffs: [],
          });
          km.updatedAt = now;
          saveStore();
          broadcastEvent('team_updated', { action: 'km_indexed', from: emp.id });
        }

        const handoff = {
          type: 'memory',
          target: 'Knowledge Manager',
          summary: `${safeTopic} (${relPath})`,
        };
        return {
          ok: true,
          serverName: 'Knowledge Manager',
          toolName: 'remember_finding',
          teamHandoff: handoff,
          output: JSON.stringify({ stored: true, vaultNote: relPath }),
        };
      },
    },
    {
      fnName: 'team__create_skill',
      serverId: 'team',
      serverName: 'Skills Library',
      toolName: 'create_skill',
      description:
        'Create and install a reusable procedure/playbook as an active workspace skill in J.A.R.V.I.S.',
      inputSchema: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Kebab-case skill slug, e.g. "design-site-audit"' },
          name: { type: 'string', description: 'Human-readable skill title' },
          description: { type: 'string', description: 'One-sentence trigger description' },
          body: { type: 'string', description: 'Markdown instructions for executing the skill' },
        },
        required: ['name', 'description', 'body'],
      },
      execute: async (args) => {
        const saved = skillsManager.saveSkill({
          slug: args.slug || args.name,
          name: args.name,
          description: args.description,
          body: args.body,
        });
        const skillMeta = {
          id: saved.id,
          slug: saved.slug,
          name: saved.name,
          filePath: saved.filePath,
        };
        return {
          ok: true,
          serverName: 'Skills Library',
          toolName: 'create_skill',
          skillCreated: skillMeta,
          fileChanged: saved.filePath,
          output: JSON.stringify({ installed: true, ...skillMeta }),
        };
      },
    },
    {
      fnName: 'team__share_file',
      serverId: 'team',
      serverName: 'Shared Workspace',
      toolName: 'share_file',
      description:
        'Write a report, spec, script, or artifact to the team Shared Workspace (shared/) or your dedicated agent workspace.',
      inputSchema: {
        type: 'object',
        properties: {
          filename: { type: 'string', description: 'Relative filename, e.g. "audit-report.md"' },
          content: { type: 'string', description: 'File contents (UTF-8 text/Markdown/code)' },
          scope: {
            type: 'string',
            enum: ['shared', 'agent'],
            description: 'Target workspace: "shared" (visible to all teammates) or "agent" (your private scratch folder)',
          },
        },
        required: ['filename', 'content'],
      },
      execute: async (args) => {
        const scope = args.scope === 'agent' ? 'agent' : 'shared';
        const saved = writeWorkspaceFile(scope, emp.id, args.filename, args.content || '');
        const handoff = {
          type: 'file',
          target: scope === 'shared' ? `shared/${saved.name}` : `agent/${saved.name}`,
          summary: `${saved.size} bytes`,
        };
        return {
          ok: true,
          serverName: 'Shared Workspace',
          toolName: 'share_file',
          fileChanged: saved.filePath,
          teamHandoff: handoff,
          output: JSON.stringify(saved),
        };
      },
    },
    {
      fnName: 'team__list_workspace_files',
      serverId: 'team',
      serverName: 'Shared Workspace',
      toolName: 'list_workspace_files',
      description: 'List files stored in both the Shared Workspace (shared/) and your dedicated agent workspace.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      execute: async () => {
        const shared = listWorkspaceFiles('shared', emp.id);
        const agent = listWorkspaceFiles('agent', emp.id);
        return {
          ok: true,
          serverName: 'Shared Workspace',
          toolName: 'list_workspace_files',
          output: JSON.stringify({
            sharedDirectory: shared.directory,
            sharedFiles: shared.files,
            agentDirectory: agent.directory,
            agentFiles: agent.files,
          }),
        };
      },
    },
  ];

  if (depth < 1) {
    teamTools.push({
      fnName: 'team__delegate_to_employee',
      serverId: 'team',
      serverName: 'Team Delegation',
      toolName: 'delegate_to_employee',
      description:
        'Delegate a focused sub-task to another teammate (e.g. "sr-dev", "jr-dev", "designer", "knowledge-manager", "janitor") and receive their completed work.',
      inputSchema: {
        type: 'object',
        properties: {
          employeeId: {
            type: 'string',
            description: 'Target employee ID or name (e.g. "sr-dev", "designer", "janitor")',
          },
          task: {
            type: 'string',
            description: 'Clear, self-contained task brief for that specialist',
          },
        },
        required: ['employeeId', 'task'],
      },
      execute: async (args) => {
        const target = findEmployee(args.employeeId);
        if (!target) {
          throw new Error(
            `Unknown employee "${args.employeeId}". Available: ${store.employees
              .map((e) => `${e.id} (${e.name})`)
              .join(', ')}`
          );
        }
        if (target.id === emp.id) {
          throw new Error('Cannot delegate a task to yourself; execute it directly.');
        }

        const delegatedRes = await runEmployeeSubtask(target, args.task, {
          fromEmployee: emp,
          depth: depth + 1,
        });

        const handoff = {
          type: 'delegate',
          target: target.name,
          summary: delegatedRes.reply.slice(0, 140),
        };
        return {
          ok: true,
          serverName: target.name,
          toolName: `delegate → ${target.name}`,
          teamHandoff: handoff,
          output: JSON.stringify({
            from: target.name,
            employeeId: target.id,
            reply: delegatedRes.reply,
            filesWritten: delegatedRes.filesWritten,
            skillsCreated: delegatedRes.skillsCreated,
          }),
        };
      },
    });
  }

  return [...codingTools, ...teamTools, ...utilityTools, ...mcpManager.getAllActiveTools()];
}

function buildEmployeeSystemPrompt(emp, { channel = null } = {}) {
  const rosterSummary = store.employees
    .map((e) => `- **${e.name}** (\`id: "${e.id}"\`) — ${e.role}`)
    .join('\n');

  const agentWs = emp.workspaceDir || ensureAgentWorkspace(emp.id);
  let sys = `You are **${emp.name}**, an autonomous AI employee inside the J.A.R.V.I.S. OpenBot Workspace.
Role: ${emp.role}
Default Working Directory (cwd): ${emp.cwd || ROOT_DIR}
Dedicated Agent Workspace: ${agentWs}
Team Shared Folder: ${SHARED_WORKSPACE_DIR}

# Specialist Instructions
${emp.instructions}

# Team Roster (Available Teammates)
${rosterSummary}

# Engineering & Execution Standards (Claude Code Parity)
- You have direct access to Claude Code-grade codebase tools (\`jarvis__code_glob\`, \`jarvis__code_grep\`, \`jarvis__code_read\`, \`jarvis__code_edit\`, \`jarvis__code_write\`, \`jarvis__code_bash\`, \`jarvis__code_git\`), Shared Workspace file tools (\`team__share_file\`, \`team__list_workspace_files\`), browser/web tools, and team tools (\`team__delegate_to_employee\`, \`team__post_channel\`, \`team__remember_finding\`, \`team__create_skill\`).
- Never guess file contents: always inspect files with \`jarvis__code_read\` before calling \`jarvis__code_edit\`.
- Prefer minimal, clean, production-ready implementations with zero placeholder code.
- Structure substantial reports cleanly with clear headings/numbered takeaways, and concisely note any skills created, memory/channel handoffs, or files written.`;

  if (emp.contextSummary) {
    sys += `\n\n# Compacted Earlier Memory (${emp.compactedCount || 0} earlier turns summarized)\n${emp.contextSummary}`;
  }

  if (channel) {
    sys += `\n\n# Active Channel Context
You are responding inside the shared team channel **#${channel.name}** (${channel.subtitle}). Keep your response collaborative, direct, and attributed to your expertise as **${emp.name}**.`;
    if (channel.contextSummary) {
      sys += `\n\n# Compacted Channel Context\n${channel.contextSummary}`;
    }
  }

  return sys;
}

function summarizeArtifacts(toolCalls = []) {
  const filesSet = new Set();
  const skillsCreated = [];
  const handoffs = [];

  for (const tc of toolCalls) {
    if (tc.fileChanged) filesSet.add(tc.fileChanged);
    if (tc.skillCreated) skillsCreated.push(tc.skillCreated);
    if (tc.teamHandoff) handoffs.push(tc.teamHandoff);
  }

  return {
    filesWritten: Array.from(filesSet),
    skillsCreated,
    handoffs,
  };
}

async function runEmployeeSubtask(emp, taskText, { fromEmployee, depth = 1 }) {
  const now = new Date().toISOString();
  const promptText = `[Delegated by ${fromEmployee.name}]: ${String(taskText || '').trim()}`;
  pushBounded(emp.messages, {
    id: `${Date.now()}-delu-${crypto.randomUUID().slice(0, 4)}`,
    role: 'user',
    senderName: fromEmployee.name,
    content: promptText,
    timestamp: now,
  });

  setEmployeeWorking(emp.id, true);
  try {
    const contextMsgs = emp.messages.slice(-14).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const res = await llmService.chat({
      messages: contextMsgs,
      source: `employee:${emp.id}`,
      overrideProvider: emp.preferredProvider,
      overrideModel: emp.preferredModel,
      customSystemInstruction: buildEmployeeSystemPrompt(emp),
      extraTools: buildEmployeeTools(emp, { depth }),
      skipMemoryExtract: true,
    });

    const artifacts = summarizeArtifacts(res.toolCalls);
    const replyNow = new Date().toISOString();
    pushBounded(emp.messages, {
      id: `${Date.now()}-dela-${crypto.randomUUID().slice(0, 4)}`,
      role: 'assistant',
      authorAgentId: emp.id,
      authorName: emp.name,
      authorShape: emp.avatarShape,
      authorColor: emp.color,
      content: res.reply,
      provider: res.provider,
      model: res.model,
      latencyMs: res.latencyMs,
      tokens: res.tokens,
      toolCalls: res.toolCalls || [],
      ...artifacts,
      timestamp: replyNow,
    });
    emp.updatedAt = replyNow;
    saveStore();
    if (emp.id === 'manager') {
      conversationStore.appendExchange(
        promptText,
        { ...res, toolCalls: res.toolCalls || [] },
        'team:manager',
        { skipManagerSync: true }
      );
    }
    broadcastEvent('team_updated', { action: 'delegation_done', employeeId: emp.id });
    return { ...res, ...artifacts };
  } finally {
    setEmployeeWorking(emp.id, false);
  }
}

function resolveChannelResponder(channel, text) {
  const lower = String(text || '').toLowerCase();
  for (const emp of store.employees) {
    if (!channel.memberIds.includes(emp.id)) continue;
    if (
      lower.includes(`@${emp.id.toLowerCase()}`) ||
      lower.includes(`@${emp.name.toLowerCase()}`)
    ) {
      return emp;
    }
  }
  const firstWordMention = lower.match(/@([a-z0-9_-]+)/);
  if (firstWordMention) {
    const matched = findEmployee(firstWordMention[1]);
    if (matched) return matched;
  }
  return (
    store.employees.find((e) => e.id === channel.leadAgentId) ||
    store.employees.find((e) => channel.memberIds.includes(e.id)) ||
    store.employees[0]
  );
}

export async function streamTeamMessage({
  targetType = 'employee',
  targetId,
  message,
  onAgentStart = null,
  onDelta = null,
  onToolCall = null,
}) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) throw new Error('Message is required');

  const now = new Date().toISOString();

  if (targetType === 'channel') {
    const channel = findChannel(targetId);
    if (!channel) throw new Error(`Channel not found: ${targetId}`);
    const responder = resolveChannelResponder(channel, cleanMsg);
    if (!responder) throw new Error('No employees available to respond in channel');

    pushBounded(channel.messages, {
      id: `${Date.now()}-cu`,
      role: 'user',
      content: cleanMsg,
      timestamp: now,
    });
    channel.updatedAt = now;
    saveStore();

    if (onAgentStart) {
      onAgentStart({
        agentId: responder.id,
        name: responder.name,
        role: responder.role,
        avatarShape: responder.avatarShape,
        color: responder.color,
      });
    }

    setEmployeeWorking(responder.id, true);
    try {
      const recentMsgs = channel.messages.slice(-20).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content:
          m.role === 'assistant' && m.authorName
            ? `[${m.authorName}]: ${m.content}`
            : m.content,
      }));

      const res = await llmService.chatStream({
        messages: recentMsgs,
        source: `channel:${channel.id}`,
        overrideProvider: responder.preferredProvider,
        overrideModel: responder.preferredModel,
        customSystemInstruction: buildEmployeeSystemPrompt(responder, { channel }),
        extraTools: buildEmployeeTools(responder, { depth: 0 }),
        onDelta,
        onToolCall,
        skipMemoryExtract: false,
      });

      const artifacts = summarizeArtifacts(res.toolCalls);
      const doneIso = new Date().toISOString();
      const savedMsg = {
        id: `${Date.now()}-ca`,
        role: 'assistant',
        authorAgentId: responder.id,
        authorName: responder.name,
        authorShape: responder.avatarShape,
        authorColor: responder.color,
        content: res.reply,
        provider: res.provider,
        model: res.model,
        latencyMs: res.latencyMs,
        tokens: res.tokens,
        toolCalls: res.toolCalls || [],
        ...artifacts,
        timestamp: doneIso,
      };
      pushBounded(channel.messages, savedMsg);
      channel.updatedAt = doneIso;
      saveStore();
      broadcastEvent('team_updated', { action: 'channel_message', channelId: channel.id });
      maybeAutoCompact('channel', channel);
      return { ...res, ...artifacts, message: savedMsg };
    } finally {
      setEmployeeWorking(responder.id, false);
    }
  }

  // Direct Employee DM
  const emp = findEmployee(targetId);
  if (!emp) throw new Error(`Employee not found: ${targetId}`);

  pushBounded(emp.messages, {
    id: `${Date.now()}-eu`,
    role: 'user',
    content: cleanMsg,
    timestamp: now,
  });
  emp.updatedAt = now;
  saveStore();

  if (onAgentStart) {
    onAgentStart({
      agentId: emp.id,
      name: emp.name,
      role: emp.role,
      avatarShape: emp.avatarShape,
      color: emp.color,
    });
  }

  setEmployeeWorking(emp.id, true);
  try {
    const recentMsgs = emp.messages.slice(-24).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const res = await llmService.chatStream({
      messages: recentMsgs,
      source: `employee:${emp.id}`,
      overrideProvider: emp.preferredProvider,
      overrideModel: emp.preferredModel,
      customSystemInstruction: buildEmployeeSystemPrompt(emp),
      extraTools: buildEmployeeTools(emp, { depth: 0 }),
      onDelta,
      onToolCall,
      skipMemoryExtract: false,
    });

    const artifacts = summarizeArtifacts(res.toolCalls);
    const doneIso = new Date().toISOString();
    const savedMsg = {
      id: `${Date.now()}-ea`,
      role: 'assistant',
      authorAgentId: emp.id,
      authorName: emp.name,
      authorShape: emp.avatarShape,
      authorColor: emp.color,
      content: res.reply,
      provider: res.provider,
      model: res.model,
      latencyMs: res.latencyMs,
      tokens: res.tokens,
      toolCalls: res.toolCalls || [],
      ...artifacts,
      timestamp: doneIso,
    };
    pushBounded(emp.messages, savedMsg);
    emp.updatedAt = doneIso;
    saveStore();
    if (emp.id === 'manager') {
      conversationStore.appendExchange(
        cleanMsg,
        { ...res, toolCalls: res.toolCalls || [] },
        'team:manager',
        { skipManagerSync: true }
      );
    }
    broadcastEvent('team_updated', { action: 'employee_message', employeeId: emp.id });
    maybeAutoCompact('employee', emp);
    return { ...res, ...artifacts, message: savedMsg };
  } finally {
    setEmployeeWorking(emp.id, false);
  }
}
