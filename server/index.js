import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import {
  ENV,
  DIST_DIR,
  JARVIS_VOICES,
  getSettings,
  saveSettings,
} from './config.js';
import { registerSseClient, broadcastEvent } from './events.js';
import * as llmService from './llmService.js';
import * as ttsService from './ttsService.js';
import * as sttService from './sttService.js';
import * as localSttService from './localSttService.js';
import * as conversationStore from './conversationStore.js';
import * as obsidianMemory from './obsidianMemory.js';
import * as taskScheduler from './taskScheduler.js';
import * as telemetry from './telemetry.js';
import * as mcpManager from './mcpManager.js';
import * as skillsManager from './skillsManager.js';
import * as activeTasksManager from './activeTasksManager.js';
import * as appControl from './appControlService.js';
import * as browserControl from './browserControlService.js';
import * as claudeCodeService from './claudeCodeService.js';
import * as backgroundCoding from './backgroundCoding.js';
import * as proactiveSpeech from './proactiveSpeech.js';
import * as wakeWordService from './wakeWordService.js';
import * as voiceReflexes from './voiceReflexes.js';
import * as employeeSystem from './employeeSystem.js';
import * as approvalService from './approvalService.js';
import * as employeeQueue from './employeeQueue.js';
import * as marketplaceCatalog from './marketplaceCatalog.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

function appendChatExchange(userText, result, source = 'chat') {
  conversationStore.appendExchange(userText, result, source);
}

// --- Telemetry & Events ---

app.get('/api/telemetry', (_req, res) => {
  res.json({
    system: telemetry.getLiveSystemMetrics(),
    opencode: llmService.getOpencodeStatus(),
    wake: wakeWordService.getStatus(),
    stt: localSttService.getStatus(),
    settings: getSettings(),
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: opencode_status\ndata: ${JSON.stringify(llmService.getOpencodeStatus())}\n\n`);
  res.write(`event: wake_status\ndata: ${JSON.stringify(wakeWordService.getStatus())}\n\n`);
  res.write(`event: approvals_updated\ndata: ${JSON.stringify(approvalService.getApprovalState())}\n\n`);
  res.write(`event: team_queue_updated\ndata: ${JSON.stringify(employeeQueue.getQueueState())}\n\n`);
  registerSseClient(res);
});

// --- Models & Settings ---

app.get('/api/models', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const [gemini, opencode] = await Promise.all([
    llmService.fetchGeminiModels(forceRefresh),
    llmService.fetchOpencodeModels(forceRefresh),
  ]);
  const opencodeStatus = llmService.getOpencodeStatus();
  res.json({
    gemini,
    opencode,
    opencodeStatus,
    voices: JARVIS_VOICES,
  });
});

app.get('/api/settings', (_req, res) => {
  res.json({ settings: getSettings(), voices: JARVIS_VOICES });
});

app.put('/api/settings', async (req, res) => {
  const body = req.body || {};
  const updated = saveSettings(body);
  if (
    'wakeWordEnabled' in body ||
    'wakeAudioDevice' in body ||
    'wakeSensitivity' in body ||
    'wakeWordPhrase' in body ||
    'wakeFollowUpSeconds' in body ||
    'wakeHeadlessSpeak' in body
  ) {
    await wakeWordService.applySettings(updated).catch(() => {});
  }
  res.json({ settings: updated });
  broadcastEvent('settings_updated', updated);
});

// --- Persistent Chat & Conversations ---

app.get('/api/chat/history', (_req, res) => {
  const active = conversationStore.getActiveConversation();
  res.json({
    conversationId: active.id,
    title: active.title,
    summary: active.summary || '',
    messages: active.messages || [],
    conversations: conversationStore.listConversations(),
  });
});

app.delete('/api/chat/history', (_req, res) => {
  conversationStore.clearActiveConversation();
  res.json({ ok: true });
});

app.get('/api/conversations', (_req, res) => {
  const active = conversationStore.getActiveConversation();
  res.json({
    activeId: active.id,
    conversations: conversationStore.listConversations(),
  });
});

app.post('/api/conversations', (req, res) => {
  const conv = conversationStore.createConversation(req.body?.title);
  res.status(201).json({
    conversation: conv,
    conversations: conversationStore.listConversations(),
  });
});

app.post('/api/conversations/:id/activate', (req, res) => {
  try {
    const conv = conversationStore.switchConversation(req.params.id);
    res.json({
      conversationId: conv.id,
      title: conv.title,
      summary: conv.summary || '',
      messages: conv.messages || [],
      conversations: conversationStore.listConversations(),
    });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/conversations/:id', (req, res) => {
  try {
    const active = conversationStore.deleteConversation(req.params.id);
    res.json({
      conversationId: active.id,
      title: active.title,
      messages: active.messages || [],
      conversations: conversationStore.listConversations(),
    });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { messages, message, source = 'chat', overrideProvider, overrideModel } = req.body || {};
    const ctx = conversationStore.getLlmContext(24);
    let msgList = Array.isArray(messages) ? messages : [];
    if (msgList.length === 0 && message) {
      msgList = [...ctx.recentMessages, { role: 'user', content: String(message) }];
    }

    if (msgList.length === 0) {
      return res.status(400).json({ error: 'No messages provided' });
    }

    const lastUser = [...msgList].reverse().find((m) => m.role === 'user');
    const reflexResult = lastUser?.content
      ? voiceReflexes.matchAndRunReflex(lastUser.content, {
          clearHistoryFn: () => conversationStore.clearActiveConversation(),
        })
      : null;

    if (reflexResult) {
      obsidianMemory.recordImmediateTurn(lastUser.content, reflexResult.reply, {
        source,
        model: reflexResult.model,
        toolCalls: reflexResult.toolCalls,
      });
      if (!reflexResult.toolCalls?.some((t) => t.name === 'settings_control')) {
        appendChatExchange(lastUser.content, reflexResult, source);
      }
      return res.json(reflexResult);
    }

    const extraSystemContext = ctx.summary
      ? `# Earlier Conversation Summary (Persistent Thread: ${ctx.title})\n${ctx.summary}`
      : '';

    employeeSystem.setManagerWorking(true);
    let result;
    try {
      result = await llmService.chat({
        messages: msgList,
        source,
        overrideProvider,
        overrideModel,
        extraSystemContext,
      });
    } finally {
      employeeSystem.setManagerWorking(false);
    }

    appendChatExchange(lastUser?.content || '', result, source);
    conversationStore.maybeUpdateRollingSummary(llmService.runSmallTask).catch(() => {});

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/chat/stream', async (req, res) => {
  const sendSse = (event, payload) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const { messages, message, source = 'chat', overrideProvider, overrideModel } = req.body || {};
    const ctx = conversationStore.getLlmContext(24);
    let msgList = Array.isArray(messages) ? messages : [];
    if (msgList.length === 0 && message) {
      msgList = [...ctx.recentMessages, { role: 'user', content: String(message) }];
    }

    if (msgList.length === 0) {
      return res.status(400).json({ error: 'No messages provided' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const lastUser = [...msgList].reverse().find((m) => m.role === 'user');
    const reflexResult = lastUser?.content
      ? voiceReflexes.matchAndRunReflex(lastUser.content, {
          clearHistoryFn: () => conversationStore.clearActiveConversation(),
        })
      : null;

    if (reflexResult) {
      obsidianMemory.recordImmediateTurn(lastUser.content, reflexResult.reply, {
        source,
        model: reflexResult.model,
        toolCalls: reflexResult.toolCalls,
      });
      if (!reflexResult.toolCalls?.some((t) => t.name === 'settings_control')) {
        appendChatExchange(lastUser.content, reflexResult, source);
      }
      sendSse('delta', { text: reflexResult.reply });
      sendSse('done', reflexResult);
      return res.end();
    }

    const extraSystemContext = ctx.summary
      ? `# Earlier Conversation Summary (Persistent Thread: ${ctx.title})\n${ctx.summary}`
      : '';

    employeeSystem.setManagerWorking(true);
    let result;
    try {
      result = await llmService.chatStream({
        messages: msgList,
        source,
        overrideProvider,
        overrideModel,
        extraSystemContext,
        onDelta: (chunk) => sendSse('delta', { text: chunk }),
        onToolCall: (tc) => sendSse('tool_call', tc),
      });
    } finally {
      employeeSystem.setManagerWorking(false);
    }

    appendChatExchange(lastUser?.content || '', result, source);
    conversationStore.maybeUpdateRollingSummary(llmService.runSmallTask).catch(() => {});

    sendSse('done', result);
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      sendSse('error', { error: err.message });
      if (!res.writableEnded) res.end();
    }
  }
});

// --- OpenBot Employee Agents & Channels Workspace ---

app.get('/api/team', (_req, res) => {
  res.json(employeeSystem.getTeamState());
});

app.post('/api/team/employees', (req, res) => {
  try {
    const emp = employeeSystem.createEmployee(req.body || {});
    res.json({ employee: emp, team: employeeSystem.getTeamState() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/team/employees/:id', (req, res) => {
  try {
    const emp = employeeSystem.updateEmployee(req.params.id, req.body || {});
    res.json({ employee: emp, team: employeeSystem.getTeamState() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/team/employees/:id', (req, res) => {
  try {
    const team = employeeSystem.deleteEmployee(req.params.id);
    res.json({ ok: true, team });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/team/channels', (req, res) => {
  try {
    const ch = employeeSystem.createChannel(req.body || {});
    res.json({ channel: ch, team: employeeSystem.getTeamState() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/team/clear', (req, res) => {
  try {
    const { targetType = 'employee', targetId } = req.body || {};
    const team = employeeSystem.clearThread(targetType, targetId);
    res.json({ ok: true, team });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/team/message/stream', async (req, res) => {
  const sendSse = (event, payload) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const { targetType = 'employee', targetId, message } = req.body || {};
    if (!targetId || !message || !String(message).trim()) {
      return res.status(400).json({ error: 'targetId and message are required' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const result = await employeeSystem.streamTeamMessage({
      targetType,
      targetId,
      message,
      onAgentStart: (agent) => sendSse('agent_start', agent),
      onDelta: (chunk) => sendSse('delta', { text: chunk }),
      onToolCall: (tc) => sendSse('tool_call', tc),
    });

    sendSse('done', result);
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      sendSse('error', { error: err.message });
      if (!res.writableEnded) res.end();
    }
  }
});

// --- OpenBot Workspaces & Shared File Exchange ---

app.get('/api/team/files', (req, res) => {
  try {
    const scope = req.query.scope === 'agent' ? 'agent' : 'shared';
    const agentId = String(req.query.agentId || 'manager');
    res.json(employeeSystem.listWorkspaceFiles(scope, agentId));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/team/files/read', (req, res) => {
  try {
    const scope = req.query.scope === 'agent' ? 'agent' : 'shared';
    const agentId = String(req.query.agentId || 'manager');
    const name = String(req.query.name || '');
    res.json(employeeSystem.readWorkspaceFile(scope, agentId, name));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/team/files', (req, res) => {
  try {
    const { scope = 'shared', agentId = 'manager', name, content = '' } = req.body || {};
    res.json(employeeSystem.writeWorkspaceFile(scope, agentId, name, content));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/team/files', (req, res) => {
  try {
    const scope = req.query.scope === 'agent' ? 'agent' : 'shared';
    const agentId = String(req.query.agentId || 'manager');
    const name = String(req.query.name || '');
    res.json(employeeSystem.deleteWorkspaceFile(scope, agentId, name));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- OpenBot Context Compacting ---

app.post('/api/team/compact', async (req, res) => {
  try {
    const { targetType = 'employee', targetId } = req.body || {};
    if (!targetId) return res.status(400).json({ error: 'targetId is required' });
    res.json(await employeeSystem.compactThread(targetType, targetId));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- OpenBot Crash-Safe FIFO Task Queue ---

app.get('/api/team/queue', (_req, res) => {
  res.json(employeeQueue.getQueueState());
});

app.post('/api/team/queue', (req, res) => {
  try {
    res.status(201).json(employeeQueue.enqueueTask(req.body || {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/team/queue/pause', (_req, res) => {
  res.json(employeeQueue.pauseQueue());
});

app.post('/api/team/queue/resume', (_req, res) => {
  res.json(employeeQueue.resumeQueue());
});

app.post('/api/team/queue/:id/cancel', (req, res) => {
  try {
    res.json(employeeQueue.cancelTask(req.params.id));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/team/queue/:id/retry', (req, res) => {
  try {
    res.json(employeeQueue.retryTask(req.params.id));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/team/queue/completed', (_req, res) => {
  res.json(employeeQueue.clearCompleted());
});

// --- Human-in-the-Loop Approval Inbox ---

app.get('/api/approvals', (_req, res) => {
  res.json(approvalService.getApprovalState());
});

app.put('/api/approvals/mode', (req, res) => {
  try {
    res.json(approvalService.setApprovalMode(req.body?.mode));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/approvals/:id/approve', (req, res) => {
  try {
    res.json(approvalService.resolveApproval(req.params.id, true, req.body?.note || ''));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/approvals/:id/deny', (req, res) => {
  try {
    res.json(approvalService.resolveApproval(req.params.id, false, req.body?.note || ''));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

// --- OpenBot Marketplace & GitHub SKILL.md Importer ---

app.get('/api/marketplace', (_req, res) => {
  res.json(marketplaceCatalog.getCatalog());
});

app.post('/api/marketplace/install-agent', (req, res) => {
  try {
    res.json(marketplaceCatalog.installCatalogAgent(req.body?.id, employeeSystem));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/marketplace/install-skill', (req, res) => {
  try {
    res.json(marketplaceCatalog.installCatalogSkill(req.body?.id, skillsManager));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/marketplace/import-skill-url', async (req, res) => {
  try {
    res.json(await marketplaceCatalog.importSkillFromUrl(req.body?.url, skillsManager));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Speech-to-Text (Gemini Multimodal Audio) ---

app.post('/api/stt', async (req, res) => {
  try {
    const { audioBase64, pcmBase64, mimeType } = req.body || {};
    const result = pcmBase64
      ? await sttService.transcribePcm16k(Buffer.from(pcmBase64, 'base64'))
      : await sttService.transcribeAudio(audioBase64, mimeType);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- ElevenLabs TTS (Streaming + LRU Cache) ---

const preparedTts = new Map();
const PREPARED_TTS_TTL_MS = 60 * 1000;
const MAX_PREPARED_TTS = 50;

function prunePreparedTts() {
  const now = Date.now();
  for (const [k, v] of preparedTts.entries()) {
    if (now - v.createdAt > PREPARED_TTS_TTL_MS) {
      preparedTts.delete(k);
    }
  }
  while (preparedTts.size > MAX_PREPARED_TTS) {
    const oldest = preparedTts.keys().next().value;
    preparedTts.delete(oldest);
  }
}

app.post('/api/tts/prepare', (req, res) => {
  const { text, voiceId, voicePreset, voiceSpeed } = req.body || {};
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: 'No text provided for speech synthesis' });
  }
  prunePreparedTts();
  const token = crypto.randomUUID();
  preparedTts.set(token, {
    text: String(text),
    voiceId,
    voicePreset,
    voiceSpeed,
    createdAt: Date.now(),
  });
  res.json({ token, streamUrl: `/api/tts/stream/${token}` });
});

app.get('/api/tts/stream/:token', async (req, res) => {
  prunePreparedTts();
  const entry = preparedTts.get(req.params.token);
  if (!entry) {
    return res.status(404).json({ error: 'TTS stream token expired or not found' });
  }
  preparedTts.delete(req.params.token);

  try {
    const result = await ttsService.synthesizeSpeechStream(entry.text, {
      voiceId: entry.voiceId,
      voicePreset: entry.voicePreset,
      voiceSpeed: entry.voiceSpeed,
    });

    res.setHeader('Content-Type', result.contentType || 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');

    if (result.cachedBuffer) {
      res.setHeader('X-TTS-Cache', 'HIT');
      res.setHeader('Content-Length', String(result.cachedBuffer.length));
      return res.send(result.cachedBuffer);
    }

    res.setHeader('X-TTS-Cache', 'MISS');
    const chunks = [];
    for await (const chunk of result.webStream) {
      const buf = Buffer.from(chunk);
      if (result.cacheKey) chunks.push(buf);
      if (!res.writableEnded) {
        res.write(buf);
      }
    }
    if (!res.writableEnded) res.end();
    if (result.cacheKey && chunks.length > 0) {
      ttsService.storeTtsCache(result.cacheKey, Buffer.concat(chunks));
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, voiceId, voicePreset, voiceSpeed } = req.body || {};
    const result = await ttsService.synthesizeSpeechStream(text, {
      voiceId,
      voicePreset,
      voiceSpeed,
    });
    res.setHeader('Content-Type', result.contentType || 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');

    if (result.cachedBuffer) {
      res.setHeader('X-TTS-Cache', 'HIT');
      res.setHeader('Content-Length', String(result.cachedBuffer.length));
      return res.send(result.cachedBuffer);
    }

    res.setHeader('X-TTS-Cache', 'MISS');
    const chunks = [];
    for await (const chunk of result.webStream) {
      const buf = Buffer.from(chunk);
      if (result.cacheKey) chunks.push(buf);
      if (!res.writableEnded) res.write(buf);
    }
    if (!res.writableEnded) res.end();
    if (result.cacheKey && chunks.length > 0) {
      ttsService.storeTtsCache(result.cacheKey, Buffer.concat(chunks));
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// --- Statistics ---

app.get('/api/stats', (_req, res) => {
  const full = telemetry.getFullStats();
  const { notes } = obsidianMemory.listNotes();
  const tasks = taskScheduler.listTasks();
  const schedules = taskScheduler.listSchedules();
  res.json({
    ...full,
    memoryNoteCount: notes.length,
    tasksTotal: tasks.length,
    tasksDone: tasks.filter((t) => t.status === 'done').length,
    schedulesActive: schedules.filter((s) => s.enabled).length,
    opencode: llmService.getOpencodeStatus(),
  });
});

// --- Tasks & Scheduled Tasks ---

app.get('/api/tasks', (_req, res) => {
  res.json({ tasks: taskScheduler.listTasks() });
});

app.post('/api/tasks', (req, res) => {
  try {
    const task = taskScheduler.createTask(req.body || {});
    res.status(201).json({ task });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/tasks/:id', (req, res) => {
  try {
    const task = taskScheduler.updateTask(req.params.id, req.body || {});
    res.json({ task });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/tasks/:id', (req, res) => {
  try {
    res.json(taskScheduler.deleteTask(req.params.id));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.get('/api/schedules', (_req, res) => {
  res.json({ schedules: taskScheduler.listSchedules() });
});

app.post('/api/schedules', (req, res) => {
  try {
    const schedule = taskScheduler.createSchedule(req.body || {});
    res.status(201).json({ schedule });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/schedules/:id', (req, res) => {
  try {
    const schedule = taskScheduler.updateSchedule(req.params.id, req.body || {});
    res.json({ schedule });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/schedules/:id', (req, res) => {
  try {
    res.json(taskScheduler.deleteSchedule(req.params.id));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/schedules/:id/run', async (req, res) => {
  try {
    const result = await taskScheduler.runScheduleNow(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Obsidian Memory ---

app.get('/api/memory/notes', (_req, res) => {
  res.json(obsidianMemory.listNotes());
});

app.get('/api/memory/note', (req, res) => {
  try {
    res.json(obsidianMemory.readNote(String(req.query.path || '')));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.put('/api/memory/note', (req, res) => {
  try {
    const { path: notePath, content } = req.body || {};
    res.json(obsidianMemory.writeNote(notePath, content));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/memory/note', (req, res) => {
  try {
    const { path: notePath, content = '' } = req.body || {};
    res.status(201).json(obsidianMemory.writeNote(notePath, content));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/memory/note', (req, res) => {
  try {
    res.json(obsidianMemory.deleteNote(String(req.query.path || '')));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/memory/search', (req, res) => {
  res.json({ notes: obsidianMemory.searchNotes(String(req.query.q || '')) });
});

// --- MCP Servers & Tools ---

app.get('/api/mcp/servers', (_req, res) => {
  res.json({ servers: mcpManager.listServers(), tools: mcpManager.getAllActiveTools() });
});

app.post('/api/mcp/servers', async (req, res) => {
  try {
    const server = mcpManager.addServer(req.body || {});
    if (req.body?.autoConnect !== false && server.enabled) {
      try {
        const connected = await mcpManager.connectServer(server.id);
        return res.status(201).json({ server: connected });
      } catch (connErr) {
        return res.status(201).json({ server: { ...server, status: 'error', lastError: connErr.message } });
      }
    }
    res.status(201).json({ server });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/mcp/servers/:id', (req, res) => {
  try {
    res.json({ server: mcpManager.updateServer(req.params.id, req.body || {}) });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/mcp/servers/:id', async (req, res) => {
  try {
    res.json(await mcpManager.deleteServer(req.params.id));
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/mcp/servers/:id/connect', async (req, res) => {
  try {
    const server = await mcpManager.connectServer(req.params.id);
    res.json({ server });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mcp/servers/:id/disconnect', async (req, res) => {
  try {
    res.json(await mcpManager.disconnectServer(req.params.id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mcp/call', async (req, res) => {
  try {
    const { serverId, toolName, args } = req.body || {};
    const result = await mcpManager.callTool(serverId, toolName, args);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Skills ---

app.get('/api/skills', (_req, res) => {
  res.json({ skills: skillsManager.listSkills() });
});

app.get('/api/skills/:id', (req, res) => {
  try {
    res.json({ skill: skillsManager.getSkill(decodeURIComponent(req.params.id)) });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/skills', (req, res) => {
  try {
    const skill = skillsManager.saveSkill(req.body || {});
    res.status(201).json({ skill });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/skills/:id', (req, res) => {
  try {
    const existing = skillsManager.getSkill(decodeURIComponent(req.params.id));
    const skill = skillsManager.saveSkill({
      slug: existing.slug,
      name: req.body?.name ?? existing.name,
      description: req.body?.description ?? existing.description,
      body: req.body?.body ?? existing.body,
    });
    res.json({ skill });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/skills/:id/state', (req, res) => {
  try {
    const skill = skillsManager.setSkillState(decodeURIComponent(req.params.id), req.body || {});
    res.json({ skill });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/skills/:id', (req, res) => {
  try {
    res.json(skillsManager.deleteSkill(decodeURIComponent(req.params.id)));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Active Concurrent Tasks & Claude Code ---

app.get('/api/active-tasks', (_req, res) => {
  res.json({ tasks: activeTasksManager.listTasks() });
});

app.post('/api/active-tasks/claude-code', async (req, res) => {
  try {
    const { title, prompt, cwd, model, waitForCompletion = false } = req.body || {};
    const result = await claudeCodeService.launchClaudeCodeTask({
      title,
      prompt,
      cwd,
      model,
      waitForCompletion,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/active-tasks/coding', (req, res) => {
  try {
    const {
      title,
      prompt,
      cwd,
      notifyOnDone = true,
      askFollowUpAfterPlan = false,
    } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }
    const result = backgroundCoding.dispatchBackgroundCoding({
      title,
      prompt,
      workingDir: cwd,
      notifyOnDone,
      askFollowUpAfterPlan,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/voice/speak', async (req, res) => {
  try {
    const {
      text,
      reason = 'manual_proactive',
      speak = true,
      askFollowUp = false,
      recordInChat = true,
      followUpSeconds = 18,
    } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const result = await proactiveSpeech.speakProactively(text, {
      reason,
      speak,
      askFollowUp,
      recordInChat,
      followUpSeconds,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/active-tasks/ai', (req, res) => {
  try {
    const { title, prompt, overrideProvider, overrideModel } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }
    const result = llmService.dispatchParallelAiTask({
      title,
      prompt,
      overrideProvider,
      overrideModel,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/active-tasks/:id/cancel', (req, res) => {
  try {
    res.json({ task: activeTasksManager.cancelTask(req.params.id) });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/active-tasks/finished', (_req, res) => {
  res.json({ tasks: activeTasksManager.clearFinished() });
});

// --- Direct App & Browser Control ---

app.post('/api/control/app/open', async (req, res) => {
  try {
    const { appName, args } = req.body || {};
    const result = await appControl.openApp(appName, args);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/control/app/list', async (_req, res) => {
  try {
    res.json({ apps: await appControl.listRunningApps() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/control/app/close', async (req, res) => {
  try {
    const { appName } = req.body || {};
    res.json(await appControl.closeApp(appName));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/control/browser/open', async (req, res) => {
  try {
    const { url } = req.body || {};
    res.json(await browserControl.browserOpen(url));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/control/browser/close', async (_req, res) => {
  res.json(await browserControl.browserClose());
});

// --- Always-On Wake Word & Rolling Transcript ---

app.get('/api/wake/status', (_req, res) => {
  res.json(wakeWordService.getStatus());
});

app.post('/api/wake/toggle', async (req, res) => {
  try {
    const current = getSettings();
    const desired =
      typeof req.body?.enabled === 'boolean' ? req.body.enabled : !current.wakeWordEnabled;
    const updated = saveSettings({ wakeWordEnabled: desired });
    const status = await wakeWordService.applySettings(updated);
    res.json({ settings: updated, wake: status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wake/stop-speaking', (_req, res) => {
  wakeWordService.stopSpeaking();
  res.json({ ok: true, wake: wakeWordService.getStatus() });
});

app.post('/api/wake/clear-transcript', (_req, res) => {
  wakeWordService.clearRollingTranscript();
  res.json({ ok: true, wake: wakeWordService.getStatus() });
});

app.post('/api/wake/simulate', async (req, res) => {
  try {
    const { text, speak = false } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const result = await wakeWordService.simulateUtterance(String(text), { speak: Boolean(speak) });
    res.json({ ...result, wake: wakeWordService.getStatus() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Graceful System Shutdown ---

let shuttingDown = false;
async function gracefulExit(signal = 'SHUTDOWN') {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[JARVIS] Received ${signal}. Initiating shutdown sequence...`);
  try {
    wakeWordService.shutdown();
  } catch {}
  try {
    localSttService.shutdown();
  } catch {}
  try {
    activeTasksManager.cancelAllRunning();
  } catch {}
  try {
    await browserControl.browserClose();
  } catch {}
  try {
    await mcpManager.disconnectAllServers();
  } catch {}
  setTimeout(() => process.exit(0), 250);
}

app.post('/api/system/shutdown', (_req, res) => {
  res.json({ ok: true, message: 'J.A.R.V.I.S. powering down...' });
  setTimeout(() => gracefulExit('API_SHUTDOWN'), 150);
});

process.on('SIGINT', () => gracefulExit('SIGINT'));
process.on('SIGTERM', () => gracefulExit('SIGTERM'));
process.on('SIGHUP', () => gracefulExit('SIGHUP'));

// --- Static SPA Hosting ---

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(ENV.PORT, () => {
  console.log(`[JARVIS] Interface active at http://localhost:${ENV.PORT}`);
  localSttService.init();
  llmService.fetchOpencodeModels(true).catch((err) => {
    console.warn('[OpenCode] Startup availability probe error:', err.message);
  });
  wakeWordService
    .init({
      onExchange: appendChatExchange,
      getChatHistory: () => conversationStore.getActiveConversation().messages || [],
    })
    .catch((err) => {
      console.warn('[WakeWord] Startup error:', err.message);
    });
  mcpManager.connectEnabledServers().catch(() => {});
  taskScheduler.startSchedulerLoop();
  employeeQueue.initQueueProcessor(async (item) =>
    employeeSystem.streamTeamMessage({
      targetType: item.targetType,
      targetId: item.targetId,
      message: item.message,
    })
  );
});
