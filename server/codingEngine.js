import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ENV, ROOT_DIR } from './config.js';

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.venv',
  'venv',
  'dist',
  '.next',
  'coverage',
  '__pycache__',
]);

function resolveWorkingDir(cwd, fallback = ROOT_DIR) {
  if (cwd && String(cwd).trim()) {
    const candidate = path.resolve(String(cwd).trim());
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  return fallback;
}

function resolveFilePath(filePath, cwd) {
  const raw = String(filePath || '').trim();
  if (!raw) throw new Error('filePath is required');
  return path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(cwd, raw);
}

function isProtectedSecretFile(absPath) {
  const base = path.basename(absPath).toLowerCase();
  return base === '.env' || base.startsWith('.env.');
}

function redactSecrets(text) {
  let out = String(text || '');
  for (const val of [ENV.GEMINI_API_KEY, ENV.OPENCODE_API_KEY, ENV.ELEVENLABS_API_KEY, ENV.FISH_AUDIO_API_KEY]) {
    if (val && val.length >= 8) {
      out = out.split(val).join('[REDACTED_SECRET]');
    }
  }
  return out;
}

function globToRegex(globPattern) {
  const norm = String(globPattern || '*')
    .replace(/\\/g, '/')
    .trim();
  if (!norm || norm === '*' || norm === '**' || norm === '**/*') {
    return null;
  }
  if (!/[*?[\]]/.test(norm)) {
    const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, 'i');
  }
  let rx = '^';
  for (let i = 0; i < norm.length; i++) {
    const c = norm[i];
    if (c === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          rx += '(?:.*/)?';
          i += 2;
        } else {
          rx += '.*';
          i += 1;
        }
      } else {
        rx += '[^/]*';
      }
    } else if (c === '?') {
      rx += '[^/]';
    } else if ('+^$()|[]{}.\\'.includes(c)) {
      rx += `\\${c}`;
    } else {
      rx += c;
    }
  }
  rx += '$';
  return new RegExp(rx, 'i');
}

export function codeGlob({ pattern = '**/*', cwd, maxResults = 200 } = {}) {
  const baseDir = resolveWorkingDir(cwd);
  const rx = globToRegex(pattern);
  const cap = Math.min(500, Math.max(1, Number(maxResults) || 200));
  const matches = [];

  function walk(dir) {
    if (matches.length >= cap) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (matches.length >= cap) break;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        if (isProtectedSecretFile(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(baseDir, full).replace(/\\/g, '/');
        if (!rx || rx.test(rel) || rx.test(entry.name)) {
          matches.push(rel);
        }
      }
    }
  }

  walk(baseDir);
  matches.sort((a, b) => a.localeCompare(b));
  return {
    cwd: baseDir,
    pattern,
    count: matches.length,
    truncated: matches.length >= cap,
    files: matches,
  };
}

export async function codeGrep({
  pattern,
  cwd,
  filePattern = '',
  caseSensitive = false,
  maxMatches = 80,
} = {}) {
  const q = String(pattern || '');
  if (!q) throw new Error('pattern is required for code_grep');
  const baseDir = resolveWorkingDir(cwd);
  const cap = Math.min(200, Math.max(1, Number(maxMatches) || 80));

  try {
    const rgArgs = [
      '--line-number',
      '--no-heading',
      '--color',
      'never',
      '--max-columns',
      '260',
      '--glob',
      '!.env*',
      '--glob',
      '!node_modules/**',
      '--glob',
      '!.git/**',
      '--glob',
      '!.venv/**',
      '--glob',
      '!dist/**',
    ];
    if (!caseSensitive) rgArgs.push('--ignore-case');
    if (filePattern && String(filePattern).trim()) {
      rgArgs.push('--glob', String(filePattern).trim());
    }
    rgArgs.push(q, '.');

    const { stdout } = await execFileAsync('rg', rgArgs, {
      cwd: baseDir,
      windowsHide: true,
      timeout: 12000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const lines = String(stdout || '')
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, cap)
      .map((l) => redactSecrets(l.replace(/^\.[\\/]/, '')));

    return {
      cwd: baseDir,
      engine: 'ripgrep',
      count: lines.length,
      matches: lines,
    };
  } catch (err) {
    if (err?.code === 1) {
      return { cwd: baseDir, engine: 'ripgrep', count: 0, matches: [] };
    }
  }

  // Pure-Node fallback scanner
  const rx = new RegExp(q, caseSensitive ? '' : 'i');
  const { files } = codeGlob({ pattern: filePattern || '**/*', cwd: baseDir, maxResults: 300 });
  const results = [];
  for (const rel of files) {
    if (results.length >= cap) break;
    const abs = path.join(baseDir, rel);
    try {
      const stat = fs.statSync(abs);
      if (stat.size > 512 * 1024) continue;
      const content = fs.readFileSync(abs, 'utf8');
      const fileLines = content.split(/\r?\n/);
      for (let idx = 0; idx < fileLines.length; idx++) {
        if (rx.test(fileLines[idx])) {
          results.push(`${rel}:${idx + 1}:${redactSecrets(fileLines[idx].slice(0, 240))}`);
          if (results.length >= cap) break;
        }
      }
    } catch {}
  }

  return {
    cwd: baseDir,
    engine: 'node-fallback',
    count: results.length,
    matches: results,
  };
}

export function codeRead({ filePath, cwd, startLine = 1, endLine = 260 } = {}) {
  const baseDir = resolveWorkingDir(cwd);
  const abs = resolveFilePath(filePath, baseDir);
  if (isProtectedSecretFile(abs)) {
    throw new Error('Reading .env secret files is blocked by security policy.');
  }
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${abs}`);
  }
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) {
    throw new Error(`Path is a directory, not a file: ${abs}`);
  }

  const raw = fs.readFileSync(abs, 'utf8');
  const allLines = raw.split(/\r?\n/);
  const totalLines = allLines.length;
  const s = Math.max(1, Number(startLine) || 1);
  const e = Math.min(totalLines, Math.max(s, Math.min(s + 399, Number(endLine) || s + 259)));

  const numbered = allLines
    .slice(s - 1, e)
    .map((line, i) => `${s + i}: ${redactSecrets(line)}`)
    .join('\n');

  return {
    filePath: abs,
    relativePath: path.relative(baseDir, abs).replace(/\\/g, '/'),
    totalLines,
    startLine: s,
    endLine: e,
    content: numbered,
  };
}

export function codeEdit({ filePath, cwd, target, replacement, edits } = {}) {
  const baseDir = resolveWorkingDir(cwd);
  const abs = resolveFilePath(filePath, baseDir);
  if (isProtectedSecretFile(abs)) {
    throw new Error('Modifying .env secret files is blocked by security policy.');
  }
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${abs}`);
  }

  const original = fs.readFileSync(abs, 'utf8');
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const normalizeNl = (str) => String(str ?? '').replace(/\r\n/g, '\n');

  let current = normalizeNl(original);
  const editList =
    Array.isArray(edits) && edits.length > 0
      ? edits
      : [{ target, replacement }];

  let totalReplacements = 0;
  let linesAdded = 0;
  let linesRemoved = 0;

  for (let idx = 0; idx < editList.length; idx++) {
    const item = editList[idx] || {};
    const tgt = normalizeNl(item.target);
    const rep = normalizeNl(item.replacement ?? '');
    if (!tgt) {
      throw new Error(`Edit #${idx + 1} is missing non-empty target text`);
    }
    if (!current.includes(tgt)) {
      throw new Error(
        `Edit #${idx + 1} target text was not found in ${path.basename(abs)}. Call code_read first to inspect exact lines.`
      );
    }
    const parts = current.split(tgt);
    const count = parts.length - 1;
    totalReplacements += count;
    linesRemoved += tgt.split('\n').length * count;
    linesAdded += rep.split('\n').length * count;
    current = parts.join(rep);
  }

  const outputText = newline === '\r\n' ? current.replace(/\n/g, '\r\n') : current;
  fs.writeFileSync(abs, outputText, 'utf8');

  return {
    ok: true,
    filePath: abs,
    relativePath: path.relative(baseDir, abs).replace(/\\/g, '/'),
    replacements: totalReplacements,
    linesAdded,
    linesRemoved,
  };
}

export function codeWrite({ filePath, cwd, content } = {}) {
  const baseDir = resolveWorkingDir(cwd);
  const abs = resolveFilePath(filePath, baseDir);
  if (isProtectedSecretFile(abs)) {
    throw new Error('Writing .env secret files is blocked by security policy.');
  }

  const text = String(content ?? '');
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text, 'utf8');

  return {
    ok: true,
    filePath: abs,
    relativePath: path.relative(baseDir, abs).replace(/\\/g, '/'),
    bytes: Buffer.byteLength(text, 'utf8'),
    lines: text.split(/\r?\n/).length,
  };
}

export async function codeBash({ command, cwd, timeoutMs = 30000 } = {}) {
  const cmd = String(command || '').trim();
  if (!cmd) throw new Error('command is required for code_bash');
  const baseDir = resolveWorkingDir(cwd);
  const timeout = Math.min(60000, Math.max(1000, Number(timeoutMs) || 30000));
  const t0 = Date.now();

  try {
    const res =
      process.platform === 'win32'
        ? await execFileAsync(
            'powershell',
            ['-NoProfile', '-NonInteractive', '-Command', cmd],
            {
              cwd: baseDir,
              windowsHide: true,
              timeout,
              maxBuffer: 4 * 1024 * 1024,
            }
          )
        : await execFileAsync('sh', ['-lc', cmd], {
            cwd: baseDir,
            timeout,
            maxBuffer: 4 * 1024 * 1024,
          });

    return {
      ok: true,
      exitCode: 0,
      cwd: baseDir,
      durationMs: Date.now() - t0,
      stdout: redactSecrets(String(res.stdout || '').slice(0, 8000)),
      stderr: redactSecrets(String(res.stderr || '').slice(0, 4000)),
    };
  } catch (err) {
    return {
      ok: false,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      cwd: baseDir,
      durationMs: Date.now() - t0,
      stdout: redactSecrets(String(err.stdout || '').slice(0, 6000)),
      stderr: redactSecrets(String(err.stderr || err.message || '').slice(0, 6000)),
    };
  }
}

export async function codeGit({ action = 'status', args = '', cwd } = {}) {
  const baseDir = resolveWorkingDir(cwd);
  const allowed = new Set(['status', 'diff', 'log', 'branch', 'show']);
  const sub = String(action || 'status').toLowerCase().trim();
  if (!allowed.has(sub)) {
    throw new Error(`Unsupported git action "${sub}". Allowed: status, diff, log, branch, show.`);
  }

  let gitArgs = [sub];
  if (sub === 'status') {
    gitArgs = ['status', '--short', '--branch'];
  } else if (sub === 'log') {
    gitArgs = ['log', '-n', '12', '--oneline', '--decorate'];
  } else if (sub === 'diff') {
    gitArgs = ['diff', '--stat'];
    if (args && String(args).trim()) {
      gitArgs = ['diff', ...String(args).trim().split(/\s+/).slice(0, 6)];
    }
  } else if (args && String(args).trim()) {
    gitArgs.push(...String(args).trim().split(/\s+/).slice(0, 6));
  }

  const { stdout, stderr } = await execFileAsync('git', gitArgs, {
    cwd: baseDir,
    windowsHide: true,
    timeout: 10000,
    maxBuffer: 2 * 1024 * 1024,
  });

  return {
    ok: true,
    cwd: baseDir,
    command: `git ${gitArgs.join(' ')}`,
    output: redactSecrets(`${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim().slice(0, 8000)),
  };
}

export function getCodingToolDefinitions() {
  return [
    {
      fnName: 'jarvis__code_glob',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_glob',
      description:
        'List or find files in a workspace directory using glob patterns (e.g. "**/*.jsx", "server/*.js", or "*"). Automatically skips node_modules, .git, .venv, and dist.',
      inputSchema: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Glob or filename pattern (default "**/*")' },
          cwd: { type: 'string', description: 'Optional workspace root directory' },
          maxResults: { type: 'number', description: 'Maximum files to return (default 200)' },
        },
      },
    },
    {
      fnName: 'jarvis__code_grep',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_grep',
      description:
        'Search file contents across the workspace using fast regex search (ripgrep). Returns file:line:match results.',
      inputSchema: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Regular expression or literal string to search for' },
          cwd: { type: 'string', description: 'Optional workspace directory' },
          filePattern: { type: 'string', description: 'Optional glob filter such as "*.jsx" or "server/**"' },
          caseSensitive: { type: 'boolean', description: 'Case-sensitive search (default false)' },
          maxMatches: { type: 'number', description: 'Max match lines to return (default 80)' },
        },
        required: ['pattern'],
      },
    },
    {
      fnName: 'jarvis__code_read',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_read',
      description:
        'Read lines of a source file with line numbers. Always read a file before editing it.',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Relative or absolute path to the file' },
          cwd: { type: 'string', description: 'Optional base directory for relative paths' },
          startLine: { type: 'number', description: '1-based start line (default 1)' },
          endLine: { type: 'number', description: '1-based inclusive end line (default 260)' },
        },
        required: ['filePath'],
      },
    },
    {
      fnName: 'jarvis__code_edit',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_edit',
      description:
        'Perform exact surgical text replacements in an existing file (single target/replacement or multiple non-overlapping edits). Preferred over rewriting whole files.',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Relative or absolute path to the file' },
          cwd: { type: 'string', description: 'Optional base directory' },
          target: { type: 'string', description: 'Exact existing text to replace (including indentation)' },
          replacement: { type: 'string', description: 'Replacement text' },
          edits: {
            type: 'array',
            description: 'Optional list of {target, replacement} pairs to apply atomically',
            items: {
              type: 'object',
              properties: {
                target: { type: 'string' },
                replacement: { type: 'string' },
              },
              required: ['target', 'replacement'],
            },
          },
        },
        required: ['filePath'],
      },
    },
    {
      fnName: 'jarvis__code_write',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_write',
      description:
        'Create a new file or overwrite an entire file with content, automatically creating parent directories.',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Relative or absolute file path to write' },
          cwd: { type: 'string', description: 'Optional base directory' },
          content: { type: 'string', description: 'Full UTF-8 file content to write' },
        },
        required: ['filePath', 'content'],
      },
    },
    {
      fnName: 'jarvis__code_bash',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_bash',
      description:
        'Execute a shell/PowerShell command in the workspace (e.g. npm test, npm run build, node --check, linter, or script) and capture stdout, stderr, and exitCode.',
      inputSchema: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Command string to run' },
          cwd: { type: 'string', description: 'Optional working directory' },
          timeoutMs: { type: 'number', description: 'Timeout in milliseconds (default 30000, max 60000)' },
        },
        required: ['command'],
      },
    },
    {
      fnName: 'jarvis__code_git',
      serverId: 'native',
      serverName: 'Codebase',
      toolName: 'code_git',
      description:
        'Inspect git repository state safely (status, diff, log, branch, show).',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['status', 'diff', 'log', 'branch', 'show'],
            description: 'Git subcommand to run',
          },
          args: { type: 'string', description: 'Optional arguments (e.g. file path for diff or commit hash for show)' },
          cwd: { type: 'string', description: 'Optional repository directory' },
        },
      },
    },
  ];
}

export async function executeCodingTool(fnName, args = {}, defaultCwd = ROOT_DIR) {
  const merged = { ...args, cwd: args.cwd || defaultCwd };
  switch (fnName) {
    case 'jarvis__code_glob': {
      const res = codeGlob(merged);
      return { ok: true, serverName: 'Codebase', toolName: 'code_glob', output: JSON.stringify(res) };
    }
    case 'jarvis__code_grep': {
      const res = await codeGrep(merged);
      return { ok: true, serverName: 'Codebase', toolName: 'code_grep', output: JSON.stringify(res) };
    }
    case 'jarvis__code_read': {
      const res = codeRead(merged);
      return { ok: true, serverName: 'Codebase', toolName: 'code_read', output: JSON.stringify(res) };
    }
    case 'jarvis__code_edit': {
      const res = codeEdit(merged);
      return {
        ok: true,
        serverName: 'Codebase',
        toolName: 'code_edit',
        fileChanged: res.filePath,
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__code_write': {
      const res = codeWrite(merged);
      return {
        ok: true,
        serverName: 'Codebase',
        toolName: 'code_write',
        fileChanged: res.filePath,
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__code_bash': {
      const res = await codeBash(merged);
      return { ok: res.ok, serverName: 'Codebase', toolName: 'code_bash', output: JSON.stringify(res) };
    }
    case 'jarvis__code_git': {
      const res = await codeGit(merged);
      return { ok: true, serverName: 'Codebase', toolName: 'code_git', output: JSON.stringify(res) };
    }
    default:
      return null;
  }
}
