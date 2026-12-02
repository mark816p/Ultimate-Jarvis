import { ENV, JARVIS_SYSTEM_PROMPT, getSettings } from './config.js';
import * as omnirouteManager from './omnirouteManager.js';
import * as obsidianMemory from './obsidianMemory.js';
import * as telemetry from './telemetry.js';
import * as mcpManager from './mcpManager.js';
import * as skillsManager from './skillsManager.js';
import * as nativeTools from './nativeTools.js';
import * as activeTasksManager from './activeTasksManager.js';

let geminiModelsCache = { data: null, fetchedAt: 0 };
const GEMINI_CACHE_TTL_MS = 5 * 60 * 1000;

const FALLBACK_GEMINI_MODELS = [
  { id: 'gemini-flash-lite-latest', name: 'Gemini Flash-Lite Latest', provider: 'gemini' },
  { id: 'gemini-flash-latest', name: 'Gemini Flash Latest', provider: 'gemini' },
  { id: 'gemini-pro-latest', name: 'Gemini Pro Latest', provider: 'gemini' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini' },
  { id: 'gemma-4-31b-it', name: 'Gemma 4 31B IT', provider: 'gemini' },
];

/**
 * Fetch available chat-capable models from Gemini API (5-minute cache unless forceRefresh=true).
 */
export async function fetchGeminiModels(forceRefresh = false) {
  if (!ENV.GEMINI_API_KEY) return FALLBACK_GEMINI_MODELS;
  if (
    !forceRefresh &&
    geminiModelsCache.data &&
    Date.now() - geminiModelsCache.fetchedAt < GEMINI_CACHE_TTL_MS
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

/**
 * Fetch all active models from OmniRoute `/v1/models`, grouped with Antigravity CLI (`agy/*`) first.
 */
export async function fetchOmnirouteModels() {
  const status = await omnirouteManager.refreshStatus();
  if (status.status !== 'running') {
    return [];
  }
  try {
    const res = await fetch(`${ENV.OMNIROUTE_URL}/v1/models`, {
      headers: {
        Authorization: `Bearer ${ENV.OMNIROUTE_API_KEY}`,
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const all = Array.isArray(data.data) ? data.data : [];

    const active = all.filter((m) => {
      const id = String(m.id || '');
      return id && !id.includes('-disabled');
    });

    const classifyGroup = (id) => {
      if (id.startsWith('agy/') || id.startsWith('no-think/agy/') || id.startsWith('antigravity/')) {
        return { group: 'Antigravity CLI (agy)', order: 0 };
      }
      if (!id.includes('/') || id.startsWith('auto/')) {
        return { group: 'OmniRoute Combos & Auto', order: 1 };
      }
      return { group: 'Other OmniRoute Providers', order: 2 };
    };

    return active
      .map((m) => {
        const id = String(m.id);
        const { group, order } = classifyGroup(id);
        const cleanName = id
          .replace(/^no-think\/agy\//, '[no-think] ')
          .replace(/^agy\//, '')
          .replace(/^antigravity\//, '');
        return {
          id,
          name: cleanName,
          group,
          order,
          provider: 'omniroute',
        };
      })
      .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id)));
  } catch (err) {
    console.warn('[LLM] Failed fetching OmniRoute models:', err.message);
    return [];
  }
}

const HEAVY_KEYWORDS =
  /\b(code|debug|refactor|architect|design|analyze|analyse|compare|strategy|plan|write a|implement|script|program|sql|algorithm|explain in detail|summarize|review|audit|build|create)\b/i;

/**
 * Decide whether a query is a small task (Gemini API) or heavy task (OmniRoute).
 */
export function routeModel(userMessage, settings) {
  const mode = settings.provider || 'auto';
  if (mode === 'gemini') {
    return { provider: 'gemini', model: settings.geminiModel || 'gemini-flash-lite-latest' };
  }
  if (mode === 'omniroute') {
    return {
      provider: 'omniroute',
      model: settings.omnirouteModel || 'agy/gemini-3-flash',
    };
  }

  // Auto mode: short/simple -> Gemini API; heavy/complex -> OmniRoute
  const text = (userMessage || '').trim();
  const isHeavy = text.length > 180 || HEAVY_KEYWORDS.test(text) || text.includes('\n');
  if (isHeavy) {
    return {
      provider: 'omniroute',
      model: settings.omnirouteModel || 'agy/gemini-3-flash',
    };
  }
  return { provider: 'gemini', model: settings.geminiModel || 'gemini-flash-lite-latest' };
}

function buildSystemInstruction(memoryContext, skillsInfo) {
  const nowStr = new Date().toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  let prompt = `${JARVIS_SYSTEM_PROMPT}\n\nCurrent local date & time: ${nowStr}.`;

  prompt += `\n\n# Grounding & Reality Rules
- Maintain your calm, polite, articulate, subtly British J.A.R.V.I.S. demeanor, while staying **100% grounded in the real world**.
- **Never** invent fictional sci-fi telemetry, fabricated diagnostics, or roleplay (no Arc Reactors, GJ/s output, containment fields, Iron Man suit statuses, or made-up workspace parameters) unless the user explicitly asks for creative roleplay.
- Only state personal facts, preferences, or context about the user that are explicitly present in the **Persistent Obsidian Memory Context** below or stated by the user in this conversation.
- If no relevant personal facts are stored yet, respond naturally, helpfully, and concisely without guessing or fabricating details about the user.`;

  if (memoryContext && memoryContext.trim()) {
    prompt += `\n\n# Persistent Obsidian Memory Context\nAnswer from these real remembered details about the user when relevant:\n\n${memoryContext}`;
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

async function executeMcpToolCall(toolMap, fnName, args) {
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
  const meta = toolMap.get(fnName);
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

async function callGemini({ model, systemInstruction, messages, mcpTools = [] }) {
  const requested = (model || 'gemini-flash-lite-latest').replace(/^models\//, '');
  const candidates = [requested];
  for (const alt of ['gemini-flash-lite-latest', 'gemini-flash-latest']) {
    if (!candidates.includes(alt)) candidates.push(alt);
  }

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

    for (let round = 0; round < 4; round++) {
      const body = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
        },
      };
      if (geminiTools) body.tools = geminiTools;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });

      if (!res.ok) {
        const errText = await res.text();
        lastErr = new Error(`Gemini API ${res.status}: ${errText.slice(0, 240)}`);
        if ([404, 429, 503].includes(res.status)) {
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
        const responseParts = [];
        for (const part of fnCalls) {
          const fc = part.functionCall;
          const execRes = await executeMcpToolCall(toolMap, fc.name, fc.args || {});
          executedCalls.push({
            name: execRes.toolName || fc.name,
            server: execRes.serverName || 'MCP',
            ok: execRes.ok,
            preview: execRes.output.slice(0, 180),
          });
          responseParts.push({
            functionResponse: {
              name: fc.name,
              response: { result: execRes.output },
            },
          });
        }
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

async function callOmniroute({ model, systemInstruction, messages, mcpTools = [] }) {
  const targetModel = model || 'agy/gemini-3-flash';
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

  for (let round = 0; round < 4; round++) {
    const payload = {
      model: targetModel,
      messages: convo,
      temperature: 0.7,
    };
    if (openAiTools) {
      payload.tools = openAiTools;
      payload.tool_choice = 'auto';
    }

    const res = await fetch(`${ENV.OMNIROUTE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ENV.OMNIROUTE_API_KEY}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OmniRoute ${res.status}: ${errText.slice(0, 240)}`);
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

      for (const tc of msg.tool_calls) {
        const fnName = tc.function?.name;
        let parsedArgs = {};
        try {
          parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {}

        const execRes = await executeMcpToolCall(toolMap, fnName, parsedArgs);
        executedCalls.push({
          name: execRes.toolName || fnName,
          server: execRes.serverName || 'MCP',
          ok: execRes.ok,
          preview: execRes.output.slice(0, 180),
        });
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

/**
 * Primary chat / voice / scheduler completion entry point with Obsidian Memory, Skills, and MCP tools.
 */
export async function chat({
  messages = [],
  source = 'chat',
  overrideProvider = null,
  overrideModel = null,
}) {
  const settings = getSettings();
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  let chosen = routeModel(lastUserMsg, settings);
  if (overrideProvider && ['gemini', 'omniroute'].includes(overrideProvider)) {
    chosen = {
      provider: overrideProvider,
      model:
        overrideModel ||
        (overrideProvider === 'gemini' ? settings.geminiModel : settings.omnirouteModel),
    };
  } else if (overrideModel) {
    chosen.model = overrideModel;
  }

  const memoryContext = obsidianMemory.buildContext(lastUserMsg);
  const skillsInfo =
    source === 'scheduler' ? { active: [], catalog: [] } : skillsManager.resolveActiveSkills(lastUserMsg);
  const mcpTools =
    source === 'scheduler' || source === 'parallel_task'
      ? []
      : [...nativeTools.getNativeTools(dispatchParallelAiTask), ...mcpManager.getAllActiveTools()];
  const systemInstruction = buildSystemInstruction(memoryContext, skillsInfo);

  const t0 = Date.now();
  let actualProvider = chosen.provider;
  let result;
  let fallbackNotice = null;

  try {
    if (chosen.provider === 'omniroute') {
      const status = await omnirouteManager.refreshStatus();
      if (status.status !== 'running') {
        throw new Error(`OmniRoute is currently ${status.status}`);
      }
      result = await callOmniroute({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
      });
    } else {
      result = await callGemini({
        model: chosen.model,
        systemInstruction,
        messages,
        mcpTools,
      });
    }
  } catch (primaryErr) {
    if (chosen.provider === 'omniroute') {
      console.warn(`[LLM] OmniRoute failed (${primaryErr.message}); falling back to Gemini API`);
      actualProvider = 'gemini';
      fallbackNotice = `OmniRoute (${chosen.model}) unavailable — handled via Gemini fallback.`;
      result = await callGemini({
        model: settings.geminiModel || 'gemini-flash-lite-latest',
        systemInstruction,
        messages,
        mcpTools,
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

  if (source !== 'scheduler' && lastUserMsg) {
    obsidianMemory.extractAndStore(lastUserMsg, result.text, runSmallTask).catch(() => {});
  }

  return {
    reply: result.text,
    provider: actualProvider,
    model: result.model,
    latencyMs,
    tokens: result.tokens,
    fallbackNotice,
    memoryUpdated: source !== 'scheduler',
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
