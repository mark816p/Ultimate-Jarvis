import crypto from 'node:crypto';
import { ENV, JARVIS_SYSTEM_PROMPT, getSettings, saveSettings } from './config.js';
import { broadcastEvent } from './events.js';
import * as obsidianMemory from './obsidianMemory.js';
import * as telemetry from './telemetry.js';
import * as mcpManager from './mcpManager.js';
import * as skillsManager from './skillsManager.js';
import * as nativeTools from './nativeTools.js';
import * as activeTasksManager from './activeTasksManager.js';

let geminiModelsCache = { data: null, fetchedAt: 0 };
let opencodeModelsCache = { data: null, fetchedAt: 0 };
let opencodeProbeInFlight = null;
const MODEL_CACHE_TTL_MS = 5 * 60 * 1000;

const opencodeProbeState = {
  status: ENV.OPENCODE_API_KEY ? 'probing' : 'unconfigured',
  baseUrl: ENV.OPENCODE_BASE_URL,
  testedCount: 0,
  availableCount: 0,
  lastError: null,
  probedAt: 0,
};

const FALLBACK_GEMINI_MODELS = [
  { id: 'gemini-flash-latest', name: 'Gemini Flash Latest', provider: 'gemini' },
  { id: 'gemini-flash-lite-latest', name: 'Gemini Flash-Lite Latest', provider: 'gemini' },
  { id: 'gemini-pro-latest', name: 'Gemini Pro Latest', provider: 'gemini' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini' },
  { id: 'gemma-4-31b-it', name: 'Gemma 4 31B IT', provider: 'gemini' },
];

/**
 * Optional local Ollama auto-discovery (inspired by OpenJarvis & isair/jarvis).
 */
async function fetchOllamaModels() {
  try {
    const res = await fetch('http://127.0.0.1:11434/api/tags', {
      signal: AbortSignal.timeout(600),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.models || []).map((m) => ({
      id: `ollama/${m.name}`,
      name: `Ollama · ${m.name}`,
      group: 'Local Ollama',
      order: 2,
      provider: 'opencode',
    }));
  } catch {
    return [];
  }
}

export function getOpencodeStatus() {
  return {
    ...opencodeProbeState,
    baseUrl: ENV.OPENCODE_BASE_URL,
    modelCount: opencodeModelsCache.data?.length || 0,
  };
}

/**
 * Fetch available chat-capable models from Gemini API (5-minute cache unless forceRefresh=true).
 */
export async function fetchGeminiModels(forceRefresh = false) {
  if (!ENV.GEMINI_API_KEY) return FALLBACK_GEMINI_MODELS;
  if (
    !forceRefresh &&
    geminiModelsCache.data &&
    Date.now() - geminiModelsCache.fetchedAt < MODEL_CACHE_TTL_MS
  ) {
    return geminiModelsCache.data;
  }
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        ENV.GEMINI_API_KEY
      )}&pageSize=100`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const models = (data.models || [])
      .filter((m) => {
        const methods = m.supportedGenerationMethods || [];
        const id = (m.name || '').replace(/^models\//, '');
        if (!methods.includes('generateContent')) return false;
        if (/tts|image|embedding|aqa|veo|lyria|vision-001/i.test(id)) return false;
        return true;
      })
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return {
          id,
          name: m.displayName || id,
          provider: 'gemini',
        };
      });
    const finalModels = models.length > 0 ? models : FALLBACK_GEMINI_MODELS;
    geminiModelsCache = { data: finalModels, fetchedAt: Date.now() };
    return finalModels;
  } catch (err) {
    console.warn('[LLM] Failed fetching Gemini models:', err.message);
    return geminiModelsCache.data || FALLBACK_GEMINI_MODELS;
  }
}

async function probeOpencodeModel(modelId) {
  try {
    const res = await fetch(`${ENV.OPENCODE_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.OPENCODE_API_KEY}`,
        'Content-Type': 'application/json',
        'x-opencode-session': 'jarvis-probe',
        'x-opencode-request': `probe-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 1,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 200) {
      return { ok: true };
    }

    const errText = await res.text();
    let reason = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      const errObj = parsed?.error || parsed;
      reason = errObj?.message || errObj?.type || reason;
    } catch {
      if (errText) reason = errText.slice(0, 140);
    }
    return { ok: false, status: res.status, reason };
  } catch (err) {
    return { ok: false, status: 0, reason: err.message };
  }
}

/**
 * Fetch OpenCode Free candidate models, probe each for live availability (HTTP 200),
 * and cache ONLY the models that actually work.
 */
export async function fetchOpencodeModels(forceRefresh = false) {
  if (!ENV.OPENCODE_API_KEY) {
    opencodeProbeState.status = 'unconfigured';
    opencodeProbeState.testedCount = 0;
    opencodeProbeState.availableCount = 0;
    opencodeProbeState.lastError = 'OPENCODE_API_KEY is not configured';
    opencodeModelsCache = { data: [], fetchedAt: Date.now() };
    broadcastEvent('opencode_status', getOpencodeStatus());
    return [];
  }

  if (
    !forceRefresh &&
    opencodeModelsCache.data !== null &&
    Date.now() - opencodeModelsCache.fetchedAt < MODEL_CACHE_TTL_MS
  ) {
    return opencodeModelsCache.data;
  }

  if (opencodeProbeInFlight && !forceRefresh) {
    return await opencodeProbeInFlight;
  }

  const runProbe = async () => {
    opencodeProbeState.status = 'probing';
    opencodeProbeState.lastError = null;
    broadcastEvent('opencode_status', getOpencodeStatus());

    try {
      const res = await fetch(`${ENV.OPENCODE_BASE_URL}/models`, {
        headers: {
          Authorization: `Bearer ${ENV.OPENCODE_API_KEY}`,
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const all = Array.isArray(data.data) ? data.data : [];

      const candidates = all.filter((m) => {
        const id = String(m.id || '');
        if (!id || /embedding/i.test(id)) return false;
        if (m.type && m.type !== 'chat') return false;
        const isZeroCost =
          m.cost?.text?.input?.price === 0 && m.cost?.text?.output?.price === 0;
        return isZeroCost || id.endsWith('-free');
      });

      const availableModels = [];
      let firstFailureReason = null;
      const BATCH_SIZE = 5;

      for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
        const batch = candidates.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (m) => ({ model: m, probe: await probeOpencodeModel(String(m.id)) }))
        );
        for (const { model: m, probe } of results) {
          if (probe.ok) {
            const id = String(m.id);
            availableModels.push({
              id,
              name: m.name || id,
              group: 'OpenCode Free (Verified)',
              order: 0,
              provider: 'opencode',
            });
          } else if (!firstFailureReason && probe.reason) {
            firstFailureReason = probe.reason;
          }
        }
      }

      availableModels.sort((a, b) => a.id.localeCompare(b.id));
      opencodeModelsCache = { data: availableModels, fetchedAt: Date.now() };
      opencodeProbeState.testedCount = candidates.length;
      opencodeProbeState.availableCount = availableModels.length;
      opencodeProbeState.status = availableModels.length > 0 ? 'ready' : 'unavailable';
      opencodeProbeState.lastError =
        availableModels.length > 0 ? null : firstFailureReason || 'No OpenCode free models available';
      opencodeProbeState.probedAt = Date.now();

      if (availableModels.length > 0) {
        const currentSettings = getSettings();
        if (!availableModels.some((m) => m.id === currentSettings.opencodeModel)) {
          saveSettings({ opencodeModel: availableModels[0].id });
        }
      }

      console.log(
        `[OpenCode] Probed ${candidates.length} free models -> ${availableModels.length} available.${
          availableModels.length === 0 && opencodeProbeState.lastError
            ? ` (${opencodeProbeState.lastError})`
            : ''
        }`
      );
      const ollamaModels = await fetchOllamaModels();
      const combined = [...availableModels, ...ollamaModels];
      opencodeModelsCache = { data: combined, fetchedAt: Date.now() };
      broadcastEvent('opencode_status', getOpencodeStatus());
      return combined;
    } catch (err) {
      console.warn('[LLM] Failed probing OpenCode models:', err.message);
      const ollamaModels = await fetchOllamaModels();
      opencodeModelsCache = { data: ollamaModels, fetchedAt: Date.now() };
      opencodeProbeState.testedCount = 0;
      opencodeProbeState.availableCount = ollamaModels.length;
      opencodeProbeState.status = ollamaModels.length > 0 ? 'ready' : 'unavailable';
      opencodeProbeState.lastError = err.message;
      opencodeProbeState.probedAt = Date.now();
      broadcastEvent('opencode_status', getOpencodeStatus());
      return ollamaModels;
    } finally {
      opencodeProbeInFlight = null;
    }
  };

  opencodeProbeInFlight = runProbe();
  return await opencodeProbeInFlight;
}

const HEAVY_KEYWORDS =
  /\b(code|debug|refactor|architect|design|analyze|analyse|compare|strategy|plan|write a|implement|script|program|sql|algorithm|explain in detail|summarize|review|audit|build|create)\b/i;

/**
 * Decide whether a query is a small task (Gemini API) or heavy task (OpenCode).
 */
export function routeModel(userMessage, settings, source = 'chat') {
  const mode = settings.provider || 'auto';
  const text = (userMessage || '').trim();
  const isHeavy = text.length > 180 || HEAVY_KEYWORDS.test(text) || text.includes('\n');
  const isVoice = source === 'voice' || source === 'wake_voice';

  if (isVoice && mode !== 'opencode' && settings.voiceModel && !isHeavy) {
    return { provider: 'gemini', model: settings.voiceModel };
  }

  if (mode === 'gemini') {
    return { provider: 'gemini', model: settings.geminiModel || 'gemini-3.5-flash' };
  }
  if (mode === 'opencode') {
    return {
      provider: 'opencode',
      model: settings.opencodeModel || 'mimo-v2.6-flash-free',
    };
  }

  // Auto mode: heavy/complex -> OpenCode ONLY when verified ready; otherwise route directly to Gemini
  const opencodeReady =
    opencodeProbeState.status === 'ready' && (opencodeModelsCache.data?.length || 0) > 0;
  if (isHeavy && opencodeReady) {
    return {
      provider: 'opencode',
      model: settings.opencodeModel || 'mimo-v2.6-flash-free',
    };
  }
  return { provider: 'gemini', model: settings.geminiModel || 'gemini-3.5-flash' };
}

function buildSystemInstruction(memoryContext, skillsInfo, { source = 'chat', extraSystemContext = '' } = {}) {
  const nowStr = new Date().toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  let prompt = `${JARVIS_SYSTEM_PROMPT}\n\nCurrent local date & time: ${nowStr}.`;

  prompt += `\n\n# Identity & Voice Discipline
- Your name is strictly **J.A.R.V.I.S.** (Just A Rather Very Intelligent System). Never refer to yourself as Starbucks, Chavez, Gemini, Claude, or any other name under any circumstance.
- If a user says "Jarvis" and an ambient snippet contains noise or unrelated words (such as coffee shops or background chatter), do NOT adopt those words as your name or assume they were meant for you unless the user explicitly asks about them.`;

  if (source === 'voice' || source === 'wake_voice') {
    prompt += `\n- Because this is a **spoken voice interaction**, keep your reply natural, crisp, and conversational (1 to 3 concise sentences unless detailed steps or code were explicitly asked for). Avoid markdown tables or heavy formatting when speaking.`;
  }

  prompt += `\n\n# App Control Capabilities
- You can directly control the entire J.A.R.V.I.S. application via your native \`jarvis__*\` tools whenever requested by voice or text:
  - Navigate tabs (\`jarvis__navigate_tab\`: \`team\`, \`chat\`, \`hud\`, \`active\`, \`tasks\`, \`stats\`, \`memory\`, \`tools\`).
  - Full Claude Code-grade software engineering (\`jarvis__code_glob\`, \`jarvis__code_grep\`, \`jarvis__code_read\`, \`jarvis__code_edit\`, \`jarvis__code_write\`, \`jarvis__code_bash\`, \`jarvis__code_git\`). Always inspect files with \`jarvis__code_read\` before calling \`jarvis__code_edit\`.
  - List, connect, disconnect, or add MCP servers (\`jarvis__mcp_manage\`).
  - List, enable, disable, or pin skills (\`jarvis__skills_manage\`).
  - Create, list, complete, run, or delete tasks & scheduled automations (\`jarvis__tasks_manage\`).
  - Search, read, write, or delete Obsidian Memory Vault notes (\`jarvis__memory_manage\`).
  - Change active AI provider/models, ElevenLabs voice/speed/preset, auto-speak, wake word on/off, or clear chat history (\`jarvis__settings_control\`).
  - Get live weather (\`jarvis__get_weather\`), look up factual info (\`jarvis__web_search_info\`), inspect real host diagnostics (\`jarvis__system_diagnostics\`), read/write clipboard (\`jarvis__clipboard_manage\`), launch/close Windows apps, automate Chrome/Edge via Playwright, and dispatch Claude Code or parallel AI tasks.

# Grounding & Reality Rules
- Maintain your calm, polite, articulate, subtly British J.A.R.V.I.S. demeanor, while staying **100% grounded in the real world**.
- **Never** invent fictional sci-fi telemetry, fabricated diagnostics, or roleplay (no Arc Reactors, GJ/s output, containment fields, Iron Man suit statuses, or made-up workspace parameters) unless the user explicitly asks for creative roleplay.
- Only state personal facts, preferences, or context about the user that are explicitly present in the **Persistent Obsidian Memory Context** below or stated by the user in this conversation.
- If no relevant personal facts are stored yet, respond naturally, helpfully, and concisely without guessing or fabricating details about the user.`;

  if (memoryContext && memoryContext.trim()) {
    prompt += `\n\n# Persistent Obsidian Memory Context\nAnswer from these real remembered details about the user when relevant:\n\n${memoryContext}`;
  }

  if (extraSystemContext && extraSystemContext.trim()) {
    prompt += `\n\n${extraSystemContext.trim()}`;
  }

  if (skillsInfo?.active?.length > 0) {
    prompt += `\n\n# Active Skills\nFollow these active skill instructions for this request:\n`;
    for (const s of skillsInfo.active) {
      prompt += `\n## Skill: ${s.name} (/${s.slug})\n${s.body.slice(0, 1800)}\n`;
    }
  }

  if (skillsInfo?.catalog?.length > 0) {
    const names = skillsInfo.catalog
      .slice(0, 15)
      .map((s) => `/${s.slug} (${s.name})`)
      .join(', ');
    prompt += `\n# Available Enabled Skills\nUser can invoke: ${names}.\n`;
  }

  return prompt;
}

/**
 * Convert arbitrary JSON Schema into strict Gemini Schema (preserving `properties` map keys cleanly).
 */
function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }

  let type = schema.type;
  if (Array.isArray(type)) {
    type = type.find((t) => t !== 'null') || 'string';
  }
  if (!type) {
    type = schema.properties ? 'object' : 'string';
  }

  const out = { type };
  if (typeof schema.description === 'string' && schema.description) {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    out.enum = schema.enum.map(String);
  }
  if (type === 'array' && schema.items) {
    out.items = sanitizeSchemaForGemini(schema.items);
  }
  if (type === 'object') {
    const props = {};
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [k, v] of Object.entries(schema.properties)) {
        props[k] = sanitizeSchemaForGemini(v);
      }
    }
    out.properties = props;
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required.filter((r) => typeof r === 'string' && r in props);
    }
  }
  return out;
}

function buildToolCallRecord(fnName, execRes) {
  const rec = {
    name: execRes.toolName || fnName,
    server: execRes.serverName || 'MCP',
    ok: Boolean(execRes.ok),
    preview: String(execRes.output || '').slice(0, 220),
  };
  if (execRes.fileChanged) rec.fileChanged = execRes.fileChanged;
  if (execRes.skillCreated) rec.skillCreated = execRes.skillCreated;
  if (execRes.teamHandoff) rec.teamHandoff = execRes.teamHandoff;
  return rec;
}

async function executeMcpToolCall(toolMap, fnName, args) {
  const meta = toolMap.get(fnName);
  if (meta && typeof meta.execute === 'function') {
    try {
      return await meta.execute(args || {});
    } catch (err) {
      return {
        ok: false,
        serverName: meta.serverName || 'Team',
        toolName: meta.toolName || fnName,
        output: `Error: ${err.message}`,
      };
    }
  }
  if (fnName && fnName.startsWith('jarvis__')) {
    try {
      return await nativeTools.executeNativeTool(fnName, args, dispatchParallelAiTask);
    } catch (err) {
      return {
        ok: false,
        serverName: 'System',
        toolName: fnName.replace(/^jarvis__/, ''),
        output: `Error: ${err.message}`,
      };
    }
  }
  if (!meta) {
    return { ok: false, output: `Tool "${fnName}" is not registered.` };
  }
  try {
    const res = await mcpManager.callTool(meta.serverId, meta.toolName, args);
    return {
      ok: !res.isError,
      serverName: meta.serverName,
      toolName: meta.toolName,
      output: res.text,
    };
  } catch (err) {
    return {
      ok: false,
      serverName: meta.serverName,
      toolName: meta.toolName,
      output: `Error: ${err.message}`,
    };
  }
}

const deadGeminiModels = new Map();
const GEMINI_DEAD_TTL_MS = 5 * 60 * 1000;

function markGeminiModelDead(modelId) {
  if (modelId) deadGeminiModels.set(modelId, Date.now());
}

function isGeminiModelDead(modelId) {
  const ts = deadGeminiModels.get(modelId);
  if (!ts) return false;
  if (Date.now() - ts > GEMINI_DEAD_TTL_MS) {
    deadGeminiModels.delete(modelId);
    return false;
  }
  return true;
}

function buildGeminiCandidates(model) {
  const requested = (model || 'gemini-3.5-flash').replace(/^models\//, '');
  const raw = [requested];
  for (const alt of ['gemini-3.5-flash', 'gemini-flash-lite-latest']) {
    if (!raw.includes(alt)) raw.push(alt);
  }
  const healthy = raw.filter((m) => !isGeminiModelDead(m));
  return healthy.length > 0 ? healthy : raw;
}

async function callGemini({ model, systemInstruction, messages, mcpTools = [], onToolCall = null }) {
  const candidates = buildGeminiCandidates(model);

  const toolMap = new Map(mcpTools.map((t) => [t.fnName, t]));
  const geminiTools =
    mcpTools.length > 0
      ? [
          {
            functionDeclarations: mcpTools.map((t) => ({
              name: t.fnName,
              description: t.description.slice(0, 500),
              parameters: sanitizeSchemaForGemini(t.inputSchema),
            })),
          },
        ]
      : undefined;

  let lastErr = null;

  for (const cleanModel of candidates) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cleanModel
    )}:generateContent?key=${encodeURIComponent(ENV.GEMINI_API_KEY)}`;

    let totalTokens = 0;
    const executedCalls = [];
    let modelUnavailable = false;

    for (let round = 0; round < 12; round++) {
      const body = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
        },
      };
      if (geminiTools) body.tools = geminiTools;

      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(18000),
        });
      } catch (fetchErr) {
        lastErr = fetchErr;
        markGeminiModelDead(cleanModel);
        modelUnavailable = true;
        break;
      }

      if (!res.ok) {
        const errText = await res.text();
        lastErr = new Error(`Gemini API ${res.status}: ${errText.slice(0, 240)}`);
        if ([404, 429, 503].includes(res.status)) {
          markGeminiModelDead(cleanModel);
          modelUnavailable = true;
          break;
        }
        throw lastErr;
      }

      const data = await res.json();
      totalTokens += data.usageMetadata?.totalTokenCount || 0;
      const parts = data.candidates?.[0]?.content?.parts || [];
      const fnCalls = parts.filter((p) => p.functionCall);

      if (fnCalls.length > 0) {
        contents.push({ role: 'model', parts });
        const execResults = await Promise.all(
          fnCalls.map((part) => {
            const fc = part.functionCall;
            return executeMcpToolCall(toolMap, fc.name, fc.args || {}).then((execRes) => ({
              fc,
              execRes,
            }));
          })
        );
        const responseParts = execResults.map(({ fc, execRes }) => {
          const rec = buildToolCallRecord(fc.name, execRes);
          executedCalls.push(rec);
          if (onToolCall) onToolCall(rec);
          return {
            functionResponse: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name,
              response: { result: execRes.output },
            },
          };
        });
        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      const text =
        parts
          .map((p) => p.text || '')
          .join('')
          .trim() || 'I apologize, sir, I received an empty response.';

      return {
        text,
        tokens: totalTokens || Math.ceil((JSON.stringify(messages).length + text.length) / 4),
        model: cleanModel,
        toolCalls: executedCalls,
      };
    }

    if (modelUnavailable) continue;
  }

  throw lastErr || new Error('Gemini API request failed');
}

async function callGeminiStream({
  model,
  systemInstruction,
  messages,
  mcpTools = [],
  onDelta,
  onToolCall = null,
}) {
  const candidates = buildGeminiCandidates(model);

  const toolMap = new Map(mcpTools.map((t) => [t.fnName, t]));
  const geminiTools =
    mcpTools.length > 0
      ? [
          {
            functionDeclarations: mcpTools.map((t) => ({
              name: t.fnName,
              description: t.description.slice(0, 500),
              parameters: sanitizeSchemaForGemini(t.inputSchema),
            })),
          },
        ]
      : undefined;

  let lastErr = null;

  for (const cleanModel of candidates) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cleanModel
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(ENV.GEMINI_API_KEY)}`;

    let totalTokens = 0;
    const executedCalls = [];
    let modelUnavailable = false;
    let streamedAnyText = '';

    for (let round = 0; round < 12; round++) {
      const body = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
        },
      };
      if (geminiTools) body.tools = geminiTools;

      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(18000),
        });
      } catch (fetchErr) {
        lastErr = fetchErr;
        if (!streamedAnyText) {
          markGeminiModelDead(cleanModel);
          modelUnavailable = true;
          break;
        }
        throw lastErr;
      }

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => '');
        lastErr = new Error(`Gemini API ${res.status}: ${errText.slice(0, 240)}`);
        if (!streamedAnyText && [404, 429, 503].includes(res.status)) {
          markGeminiModelDead(cleanModel);
          modelUnavailable = true;
          break;
        }
        throw lastErr;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';
      const roundParts = [];
      let roundText = '';
      let roundTokens = 0;

      const processLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') return;
        try {
          const data = JSON.parse(jsonStr);
          if (data.usageMetadata?.totalTokenCount) {
            roundTokens = data.usageMetadata.totalTokenCount;
          }
          const parts = data.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            roundParts.push(part);
            if (part.text && !part.thought) {
              roundText += part.text;
              streamedAnyText += part.text;
              if (onDelta) onDelta(part.text);
            }
          }
        } catch {}
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        let nlIdx;
        while ((nlIdx = sseBuffer.indexOf('\n')) !== -1) {
          const line = sseBuffer.slice(0, nlIdx);
          sseBuffer = sseBuffer.slice(nlIdx + 1);
          processLine(line);
        }
      }
      if (sseBuffer.trim()) {
        processLine(sseBuffer);
      }

      totalTokens += roundTokens;
      const fnCalls = roundParts.filter((p) => p.functionCall);

      if (fnCalls.length > 0) {
        contents.push({ role: 'model', parts: roundParts });
        const execResults = await Promise.all(
          fnCalls.map((part) => {
            const fc = part.functionCall;
            return executeMcpToolCall(toolMap, fc.name, fc.args || {}).then((execRes) => ({
              fc,
              execRes,
            }));
          })
        );
        const responseParts = execResults.map(({ fc, execRes }) => {
          const rec = buildToolCallRecord(fc.name, execRes);
          executedCalls.push(rec);
          if (onToolCall) onToolCall(rec);
          return {
            functionResponse: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name,
              response: { result: execRes.output },
            },
          };
        });
        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      const finalText = roundText.trim() || streamedAnyText.trim() || 'I apologize, sir, I received an empty response.';
      if (!streamedAnyText && finalText && onDelta) {
        onDelta(finalText);
      }

      return {
        text: finalText,
        tokens: totalTokens || Math.ceil((JSON.stringify(messages).length + finalText.length) / 4),
        model: cleanModel,
        toolCalls: executedCalls,
      };
    }

    if (modelUnavailable) continue;
  }

  throw lastErr || new Error('Gemini streaming API request failed');
}

async function callOpencode({ model, systemInstruction, messages, mcpTools = [], onToolCall = null }) {
  if (!ENV.OPENCODE_API_KEY) {
    throw new Error('OPENCODE_API_KEY is not configured');
  }
  const targetModel = model || 'mimo-v2.6-flash-free';
  const toolMap = new Map(mcpTools.map((t) => [t.fnName, t]));
  const openAiTools =
    mcpTools.length > 0
      ? mcpTools.map((t) => ({
          type: 'function',
          function: {
            name: t.fnName,
            description: t.description.slice(0, 500),
            parameters: t.inputSchema || { type: 'object', properties: {} },
          },
        }))
      : undefined;

  const convo = [
    { role: 'system', content: systemInstruction },
    ...messages.map((m) => ({ role: m.role, content: String(m.content || '') })),
  ];

  let totalTokens = 0;
  const executedCalls = [];

  for (let round = 0; round < 12; round++) {
    const payload = {
      model: targetModel,
      messages: convo,
      temperature: 0.7,
    };
    if (openAiTools) {
      payload.tools = openAiTools;
      payload.tool_choice = 'auto';
    }

    const res = await fetch(`${ENV.OPENCODE_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ENV.OPENCODE_API_KEY}`,
        'x-opencode-session': 'jarvis-session',
        'x-opencode-request': `jarvis-${crypto.randomUUID()}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenCode ${res.status}: ${errText.slice(0, 240)}`);
    }

    const data = await res.json();
    totalTokens += data.usage?.total_tokens || 0;
    const msg = data.choices?.[0]?.message || {};

    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      convo.push({
        role: 'assistant',
        content: msg.content || null,
        tool_calls: msg.tool_calls,
      });

      const execResults = await Promise.all(
        msg.tool_calls.map((tc) => {
          const fnName = tc.function?.name;
          let parsedArgs = {};
          try {
            parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {}
          return executeMcpToolCall(toolMap, fnName, parsedArgs).then((execRes) => ({
            tc,
            fnName,
            execRes,
          }));
        })
      );

      for (const { tc, fnName, execRes } of execResults) {
        const rec = buildToolCallRecord(fnName, execRes);
        executedCalls.push(rec);
        if (onToolCall) onToolCall(rec);
        convo.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: execRes.output,
        });
      }
      continue;
    }

    let rawText = '';
    if (typeof msg.content === 'string') {
      rawText = msg.content;
    } else if (Array.isArray(msg.content)) {
      rawText = msg.content.map((p) => p?.text || p?.content || '').join('');
    }
    if (!rawText.trim() && typeof msg.reasoning_content === 'string') {
      rawText = msg.reasoning_content;
    }
    const text = rawText.trim();
    if (!text) {
      throw new Error(`Empty completion from ${targetModel}`);
    }

    return {
      text,
      tokens: totalTokens || Math.ceil((JSON.stringify(messages).length + text.length) / 4),
      model: targetModel,
      toolCalls: executedCalls,
    };
  }

  throw new Error(`Exceeded max MCP tool rounds on ${targetModel}`);
}

/**
 * Run a lightweight background task on Gemini API (e.g. Obsidian memory extraction).
 */
export async function runSmallTask(prompt) {
  const settings = getSettings();
  const model = settings.geminiModel || 'gemini-flash-lite-latest';
  const result = await callGemini({
    model,
    systemInstruction: 'You are a precise data extraction assistant. Follow instructions strictly.',
    messages: [{ role: 'user', content: prompt }],
  });
  return result.text;
}

async function callOllama({ model, systemInstruction, messages }) {
  const cleanModel = String(model || '').replace(/^ollama\//, '');
  const res = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cleanModel,
      messages: [
        { role: 'system', content: systemInstruction },
        ...messages.map((m) => ({ role: m.role, content: String(m.content || '') })),
      ],
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  const text = String(data.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error(`Empty completion from Ollama ${cleanModel}`);
  return {
    text,
    tokens: data.usage?.total_tokens || Math.ceil((JSON.stringify(messages).length + text.length) / 4),
    model: `ollama/${cleanModel}`,
    toolCalls: [],
  };
}

/**
 * Primary chat / voice / scheduler completion entry point with Obsidian Memory, Skills, and MCP tools.
 */
export async function chat({
  messages = [],
  source = 'chat',
  overrideProvider = null,
  overrideModel = null,
  extraSystemContext = '',
  customSystemInstruction = null,
  extraTools = null,
  onToolCall = null,
  skipMemoryExtract = false,
}) {
  const settings = getSettings();
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  let chosen = routeModel(lastUserMsg, settings, source);
  if (overrideProvider && ['gemini', 'opencode'].includes(overrideProvider)) {
    chosen = {
      provider: overrideProvider,
      model:
        overrideModel ||
        (overrideProvider === 'gemini' ? settings.geminiModel : settings.opencodeModel),
    };
  } else if (overrideModel) {
    chosen.model = overrideModel;
  }

  const memoryContext = obsidianMemory.buildContext(lastUserMsg);
  const skillsInfo =
    source === 'scheduler' ? { active: [], catalog: [] } : skillsManager.resolveActiveSkills(lastUserMsg);
  const rawTools =
    source === 'scheduler' || source === 'parallel_task'
      ? []
      : [...nativeTools.getNativeTools(dispatchParallelAiTask), ...mcpManager.getAllActiveTools()];
  const isVoiceFast =
    (source === 'voice' || source === 'wake_voice') &&
    settings.voiceModel &&
    chosen.model === settings.voiceModel;
  const baseTools = isVoiceFast
    ? rawTools.filter((t) => !String(t.fnName || '').startsWith('jarvis__code_'))
    : rawTools;
  const mcpTools = Array.isArray(extraTools) ? extraTools : baseTools;
  const systemInstruction = customSystemInstruction
    ? `${customSystemInstruction}${memoryContext ? `\n\n# Persistent Obsidian Memory Context\n${memoryContext}` : ''}${extraSystemContext ? `\n\n${extraSystemContext}` : ''}`
    : buildSystemInstruction(memoryContext, skillsInfo, {
        source,
        extraSystemContext,
      });

  const t0 = Date.now();
  let actualProvider = chosen.provider;
  let result;
  let fallbackNotice = null;

  try {
    if (String(chosen.model || '').startsWith('ollama/')) {
      result = await callOllama({
        model: chosen.model,
        systemInstruction,
        messages,
      });
    } else if (chosen.provider === 'opencode') {
      result = await callOpencode({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
        onToolCall,
      });
    } else {
      result = await callGemini({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
        onToolCall,
      });
    }
  } catch (primaryErr) {
    if (chosen.provider === 'opencode') {
      console.warn(`[LLM] OpenCode failed (${primaryErr.message}); falling back to Gemini API`);
      actualProvider = 'gemini';
      fallbackNotice = `OpenCode (${chosen.model}) unavailable — handled via Gemini fallback.`;
      result = await callGemini({
        model: settings.geminiModel || 'gemini-flash-latest',
        systemInstruction,
        messages,
        mcpTools,
        onToolCall,
      });
    } else {
      telemetry.recordRequest({
        provider: chosen.provider,
        model: chosen.model,
        source,
        tokens: 0,
        latencyMs: Date.now() - t0,
        status: 'error',
      });
      throw primaryErr;
    }
  }

  const latencyMs = Date.now() - t0;
  telemetry.recordRequest({
    provider: actualProvider,
    model: result.model,
    source,
    tokens: result.tokens,
    latencyMs,
    status: 'ok',
  });

  if (!skipMemoryExtract && source !== 'scheduler' && lastUserMsg) {
    obsidianMemory
      .recordAndExtractTurn(
        lastUserMsg,
        result.text,
        { source, model: result.model, toolCalls: result.toolCalls },
        runSmallTask
      )
      .catch(() => {});
  }

  return {
    reply: result.text,
    provider: actualProvider,
    model: result.model,
    latencyMs,
    tokens: result.tokens,
    fallbackNotice,
    memoryUpdated: !skipMemoryExtract && source !== 'scheduler',
    activeSkills: skillsInfo.active.map((s) => ({ id: s.id, slug: s.slug, name: s.name })),
    toolCalls: result.toolCalls || [],
  };
}

/**
 * Streaming chat completion entry point (SSE delta tokens via Gemini streaming API).
 */
export async function chatStream({
  messages = [],
  source = 'chat',
  overrideProvider = null,
  overrideModel = null,
  extraSystemContext = '',
  customSystemInstruction = null,
  extraTools = null,
  onDelta = null,
  onToolCall = null,
  skipMemoryExtract = false,
}) {
  const settings = getSettings();
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  let chosen = routeModel(lastUserMsg, settings, source);
  if (overrideProvider && ['gemini', 'opencode'].includes(overrideProvider)) {
    chosen = {
      provider: overrideProvider,
      model:
        overrideModel ||
        (overrideProvider === 'gemini' ? settings.geminiModel : settings.opencodeModel),
    };
  } else if (overrideModel) {
    chosen.model = overrideModel;
  }

  const memoryContext = obsidianMemory.buildContext(lastUserMsg);
  const skillsInfo =
    source === 'scheduler' ? { active: [], catalog: [] } : skillsManager.resolveActiveSkills(lastUserMsg);
  const rawTools =
    source === 'scheduler' || source === 'parallel_task'
      ? []
      : [...nativeTools.getNativeTools(dispatchParallelAiTask), ...mcpManager.getAllActiveTools()];
  const isVoiceFast =
    (source === 'voice' || source === 'wake_voice') &&
    settings.voiceModel &&
    chosen.model === settings.voiceModel;
  const baseTools = isVoiceFast
    ? rawTools.filter((t) => !String(t.fnName || '').startsWith('jarvis__code_'))
    : rawTools;
  const mcpTools = Array.isArray(extraTools) ? extraTools : baseTools;
  const systemInstruction = customSystemInstruction
    ? `${customSystemInstruction}${memoryContext ? `\n\n# Persistent Obsidian Memory Context\n${memoryContext}` : ''}${extraSystemContext ? `\n\n${extraSystemContext}` : ''}`
    : buildSystemInstruction(memoryContext, skillsInfo, {
        source,
        extraSystemContext,
      });

  const t0 = Date.now();
  let actualProvider = chosen.provider;
  let result;
  let fallbackNotice = null;

  try {
    if (String(chosen.model || '').startsWith('ollama/')) {
      result = await callOllama({
        model: chosen.model,
        systemInstruction,
        messages,
      });
      if (onDelta && result.text) onDelta(result.text);
    } else if (chosen.provider === 'opencode') {
      result = await callOpencode({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
        onToolCall,
      });
      if (onDelta && result.text) onDelta(result.text);
    } else {
      result = await callGeminiStream({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
        onDelta,
        onToolCall,
      });
    }
  } catch (primaryErr) {
    if (chosen.provider === 'opencode') {
      console.warn(`[LLM] OpenCode failed (${primaryErr.message}); falling back to Gemini Stream`);
      actualProvider = 'gemini';
      fallbackNotice = `OpenCode (${chosen.model}) unavailable — handled via Gemini fallback.`;
      result = await callGeminiStream({
        model: settings.geminiModel || 'gemini-flash-latest',
        systemInstruction,
        messages,
        mcpTools,
        onDelta,
        onToolCall,
      });
    } else {
      telemetry.recordRequest({
        provider: chosen.provider,
        model: chosen.model,
        source,
        tokens: 0,
        latencyMs: Date.now() - t0,
        status: 'error',
      });
      throw primaryErr;
    }
  }

  const latencyMs = Date.now() - t0;
  telemetry.recordRequest({
    provider: actualProvider,
    model: result.model,
    source,
    tokens: result.tokens,
    latencyMs,
    status: 'ok',
  });

  if (!skipMemoryExtract && source !== 'scheduler' && lastUserMsg) {
    obsidianMemory
      .recordAndExtractTurn(
        lastUserMsg,
        result.text,
        { source, model: result.model, toolCalls: result.toolCalls },
        runSmallTask
      )
      .catch(() => {});
  }

  return {
    reply: result.text,
    provider: actualProvider,
    model: result.model,
    latencyMs,
    tokens: result.tokens,
    fallbackNotice,
    memoryUpdated: !skipMemoryExtract && source !== 'scheduler',
    activeSkills: skillsInfo.active.map((s) => ({ id: s.id, slug: s.slug, name: s.name })),
    toolCalls: result.toolCalls || [],
  };
}

/**
 * Dispatch an AI task in the background so multiple tasks can run concurrently in the Active Tasks tab.
 */
export function dispatchParallelAiTask({ title, prompt, overrideProvider = null, overrideModel = null }) {
  const settings = getSettings();
  const chosen = routeModel(prompt, settings);
  const task = activeTasksManager.createTask({
    title: title || `AI Task: ${String(prompt || '').slice(0, 60)}`,
    type: 'ai',
    model: overrideModel || chosen.model,
  });

  activeTasksManager.appendLog(task.id, `[AI] Dispatched using ${chosen.provider}:${task.model}`);

  chat({
    messages: [{ role: 'user', content: String(prompt || '') }],
    source: 'parallel_task',
    overrideProvider,
    overrideModel,
  })
    .then((res) => {
      activeTasksManager.appendLog(
        task.id,
        `[AI] Completed in ${res.latencyMs}ms (${res.tokens} tokens, ${res.model})`
      );
      activeTasksManager.appendLog(task.id, res.reply);
      activeTasksManager.completeTask(task.id, res.reply);
    })
    .catch((err) => {
      activeTasksManager.appendLog(task.id, `[AI Error] ${err.message}`);
      activeTasksManager.failTask(task.id, err.message);
    });

  return {
    taskId: task.id,
    status: 'running',
    model: task.model,
    message: `Parallel AI task started (ID: ${task.id}). Track live progress in the ACTIVE tab.`,
  };
}
