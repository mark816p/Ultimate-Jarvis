import fs from 'node:fs';
import crypto from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MCP_SERVERS_FILE } from './config.js';
import { broadcastEvent } from './events.js';

function loadServerConfigs() {
  try {
    if (fs.existsSync(MCP_SERVERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MCP_SERVERS_FILE, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.warn('[MCP] Failed reading mcp-servers.json:', err.message);
  }
  return [];
}

let serverConfigs = loadServerConfigs();
// Map<serverId, { client, transport, status, tools, lastError }>
const runtime = new Map();

function saveServerConfigs() {
  fs.writeFileSync(MCP_SERVERS_FILE, JSON.stringify(serverConfigs, null, 2), 'utf8');
}

function getRuntimeEntry(id) {
  return (
    runtime.get(id) || {
      client: null,
      transport: null,
      status: 'disconnected',
      tools: [],
      lastError: null,
    }
  );
}

function broadcastMcpState() {
  broadcastEvent('mcp_updated', { servers: listServers() });
}

export function listServers() {
  return serverConfigs.map((cfg) => {
    const rt = getRuntimeEntry(cfg.id);
    return {
      ...cfg,
      status: rt.status,
      tools: rt.tools,
      lastError: rt.lastError,
    };
  });
}

export function addServer(input) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Server name is required');
  const transport = input.transport === 'http' ? 'http' : 'stdio';

  if (transport === 'stdio' && !String(input.command || '').trim()) {
    throw new Error('Command is required for stdio MCP server');
  }
  if (transport === 'http' && !String(input.url || '').trim()) {
    throw new Error('URL is required for HTTP MCP server');
  }

  let args = input.args;
  if (typeof args === 'string') {
    args = args
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  if (!Array.isArray(args)) args = [];

  let env = input.env && typeof input.env === 'object' ? input.env : {};
  let headers = input.headers && typeof input.headers === 'object' ? input.headers : {};

  const cfg = {
    id: crypto.randomUUID(),
    name,
    transport,
    command: String(input.command || '').trim(),
    args,
    env,
    url: String(input.url || '').trim(),
    headers,
    enabled: input.enabled !== false,
    createdAt: new Date().toISOString(),
  };

  serverConfigs.push(cfg);
  saveServerConfigs();
  broadcastMcpState();
  return { ...cfg, status: 'disconnected', tools: [], lastError: null };
}

export function updateServer(id, patch) {
  const idx = serverConfigs.findIndex((s) => s.id === id);
  if (idx === -1) throw new Error('MCP server not found');
  const next = { ...serverConfigs[idx], ...patch, id };
  if (typeof next.args === 'string') {
    next.args = next.args.trim().split(/\s+/).filter(Boolean);
  }
  serverConfigs[idx] = next;
  saveServerConfigs();
  broadcastMcpState();
  const rt = getRuntimeEntry(id);
  return { ...next, status: rt.status, tools: rt.tools, lastError: rt.lastError };
}

export async function disconnectServer(id) {
  const rt = runtime.get(id);
  if (rt) {
    try {
      await rt.client?.close?.();
    } catch {}
    try {
      await rt.transport?.close?.();
    } catch {}
    runtime.set(id, {
      client: null,
      transport: null,
      status: 'disconnected',
      tools: [],
      lastError: null,
    });
    broadcastMcpState();
  }
  return { ok: true };
}

export async function deleteServer(id) {
  await disconnectServer(id);
  runtime.delete(id);
  const before = serverConfigs.length;
  serverConfigs = serverConfigs.filter((s) => s.id !== id);
  if (serverConfigs.length === before) throw new Error('MCP server not found');
  saveServerConfigs();
  broadcastMcpState();
  return { ok: true };
}

export async function connectServer(id) {
  const cfg = serverConfigs.find((s) => s.id === id);
  if (!cfg) throw new Error('MCP server not found');

  await disconnectServer(id);
  runtime.set(id, {
    client: null,
    transport: null,
    status: 'connecting',
    tools: [],
    lastError: null,
  });
  broadcastMcpState();

  try {
    let transport;
    if (cfg.transport === 'http') {
      transport = new StreamableHTTPClientTransport(new URL(cfg.url), {
        requestInit:
          cfg.headers && Object.keys(cfg.headers).length > 0
            ? { headers: cfg.headers }
            : undefined,
      });
    } else {
      const mergedEnv = { ...process.env, ...(cfg.env || {}) };
      transport = new StdioClientTransport({
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args : [],
        env: mergedEnv,
        stderr: 'pipe',
      });
    }

    const client = new Client(
      { name: 'jarvis-hud-client', version: '1.0.0' },
      { capabilities: {} }
    );

    await client.connect(transport);
    const listed = await client.listTools();
    const tools = (listed?.tools || []).map((t) => ({
      name: t.name,
      description: t.description || '',
      inputSchema: t.inputSchema || { type: 'object', properties: {} },
    }));

    runtime.set(id, {
      client,
      transport,
      status: 'connected',
      tools,
      lastError: null,
    });
    console.log(`[MCP] Connected "${cfg.name}" (${tools.length} tools)`);
    broadcastMcpState();

    return { ...cfg, status: 'connected', tools, lastError: null };
  } catch (err) {
    console.warn(`[MCP] Failed connecting "${cfg.name}":`, err.message);
    runtime.set(id, {
      client: null,
      transport: null,
      status: 'error',
      tools: [],
      lastError: err.message,
    });
    broadcastMcpState();
    throw err;
  }
}

export async function connectEnabledServers() {
  for (const cfg of serverConfigs) {
    if (!cfg.enabled) continue;
    connectServer(cfg.id).catch(() => {});
  }
}

export async function disconnectAllServers() {
  for (const cfg of serverConfigs) {
    await disconnectServer(cfg.id);
  }
}

function sanitizeSlug(str) {
  return String(str || 'srv')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
}

/**
 * Flatten all tools from currently connected MCP servers into unique function definitions.
 */
export function getAllActiveTools() {
  const result = [];
  const usedNames = new Set();

  for (const cfg of serverConfigs) {
    const rt = runtime.get(cfg.id);
    if (!rt || rt.status !== 'connected' || !rt.client) continue;
    const srvSlug = sanitizeSlug(cfg.name);

    for (const tool of rt.tools || []) {
      const toolSlug = sanitizeSlug(tool.name);
      let fnName = `mcp__${srvSlug}__${toolSlug}`.slice(0, 62);
      let suffix = 2;
      while (usedNames.has(fnName)) {
        fnName = `mcp__${srvSlug}__${toolSlug}`.slice(0, 58) + `_${suffix++}`;
      }
      usedNames.add(fnName);

      result.push({
        fnName,
        serverId: cfg.id,
        serverName: cfg.name,
        toolName: tool.name,
        description: `[MCP: ${cfg.name}] ${tool.description || tool.name}`,
        inputSchema: tool.inputSchema || { type: 'object', properties: {} },
      });
    }
  }

  return result;
}

export async function callTool(serverId, toolName, args = {}) {
  const rt = runtime.get(serverId);
  if (!rt || rt.status !== 'connected' || !rt.client) {
    throw new Error('MCP server is not connected');
  }
  const response = await rt.client.callTool({
    name: toolName,
    arguments: args && typeof args === 'object' ? args : {},
  });

  const parts = Array.isArray(response?.content) ? response.content : [];
  const text = parts
    .map((p) => {
      if (p?.type === 'text') return p.text || '';
      return JSON.stringify(p);
    })
    .join('\n')
    .trim();

  return {
    text: text || JSON.stringify(response),
    raw: response,
    isError: Boolean(response?.isError),
  };
}
