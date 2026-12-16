import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as activeTasksManager from './activeTasksManager.js';
import * as codingEngine from './codingEngine.js';
import * as approvalService from './approvalService.js';
import * as proactiveSpeech from './proactiveSpeech.js';
import { getSettings } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function buildSpokenSummary(reply, taskTitle, isQuestion) {
  const clean = String(reply || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return `Sir, I finished the background coding task "${taskTitle}".`;
  }
  if (clean.length <= 280) {
    return clean;
  }
  if (isQuestion) {
    // Preserve the trailing question so the user hears what is being asked
    const lastQ = clean.lastIndexOf('?');
    const startOfQ = Math.max(0, clean.lastIndexOf('.', lastQ - 1) + 1);
    const questionPart = clean.slice(startOfQ, lastQ + 1).trim();
    if (questionPart.length >= 20 && questionPart.length <= 280) {
      return `Sir, I've finished planning "${taskTitle}". ${questionPart}`;
    }
  }
  const firstTwo = clean.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  const clipped = firstTwo.length <= 260 ? firstTwo : `${firstTwo.slice(0, 240).trim()}...`;
  return `Sir, "${taskTitle}" is complete. ${clipped}`;
}

export function dispatchBackgroundCoding({
  prompt,
  title = '',
  workingDir = '',
  notifyOnDone = true,
  askFollowUpAfterPlan = false,
} = {}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Coding prompt is required');
  }

  const settings = getSettings();
  const cwd = workingDir || settings.claudeCodeDefaultCwd || ROOT_DIR;
  const taskTitle =
    String(title || '').trim() ||
    `Code: ${cleanPrompt.replace(/\s+/g, ' ').slice(0, 56)}`;

  const task = activeTasksManager.createTask({
    title: taskTitle,
    type: 'coding',
    model: settings.opencodeModel || settings.geminiModel || 'jarvis-coder',
    cwd,
  });

  activeTasksManager.appendLog(task.id, `[Background Coding] Started in ${cwd}`);

  (async () => {
    try {
      const llmService = await import('./llmService.js');
      const boundTools = codingEngine.getCodingToolDefinitions().map((t) => ({
        ...t,
        execute: async (args) => {
          if (approvalService.needsApproval(t.fnName, args)) {
            const approved = await approvalService.requestApproval({
              agentId: 'jarvis-coder',
              agentName: 'Jarvis Background Coder',
              toolName: t.fnName,
              summary: args?.command || args?.filePath || t.toolName,
              args,
            });
            if (!approved) {
              throw new Error(`Action "${t.toolName}" denied by user in Approval Inbox`);
            }
          }
          return codingEngine.executeCodingTool(t.fnName, args, cwd);
        },
      }));

      const planNote = askFollowUpAfterPlan
        ? '\n5. If any architectural choice or requirement is ambiguous after inspecting the codebase, stop after planning and ask the user a single clear clarifying question ending with "?".'
        : '';

      const sysPrompt = `You are J.A.R.V.I.S. operating as a Staff Software Engineer inside ${cwd} with full coding tools (code_glob, code_grep, code_read, code_edit, code_write, code_bash, code_git).
Rules:
1. Explore with code_glob and code_grep first, and ALWAYS read target files with code_read before editing.
2. Prefer surgical edits via code_edit over full rewrites unless creating a new file.
3. Verify changes with code_bash (tests/build/syntax check) or code_git diff when appropriate.
4. Conclude with a concise summary of changes made and verification results.${planNote}`;

      const res = await llmService.chat({
        messages: [{ role: 'user', content: cleanPrompt }],
        source: 'background_coding',
        customSystemInstruction: sysPrompt,
        extraTools: boundTools,
        skipMemoryExtract: true,
        onToolCall: (tc) => {
          activeTasksManager.appendLog(
            task.id,
            `[Tool ${tc.ok ? 'OK' : 'ERR'}] ${tc.name}: ${tc.preview}`
          );
        },
      });

      const reply = String(res?.reply || '').trim();
      activeTasksManager.appendLog(task.id, reply || '[Done]');
      activeTasksManager.completeTask(task.id, reply);

      if (notifyOnDone) {
        const isQuestion = Boolean(askFollowUpAfterPlan || /\?\s*$/.test(reply));
        const spoken = buildSpokenSummary(reply, taskTitle, isQuestion);
        await proactiveSpeech.speakProactively(spoken, {
          reason: isQuestion ? 'coding_question' : 'coding_complete',
          askFollowUp: isQuestion,
          recordInChat: true,
          toolCalls: res?.toolCalls || [],
          model: res?.model || 'jarvis-coder',
        });
      }
    } catch (err) {
      const msg = err?.message || String(err);
      activeTasksManager.appendLog(task.id, `[Error] ${msg}`);
      activeTasksManager.failTask(task.id, msg);
      if (notifyOnDone) {
        await proactiveSpeech.speakProactively(
          `Sir, the background coding task "${taskTitle}" ran into an error: ${msg}`,
          {
            reason: 'coding_error',
            askFollowUp: false,
            recordInChat: true,
          }
        );
      }
    }
  })();

  return {
    started: true,
    taskId: task.id,
    title: taskTitle,
    cwd,
    status: 'running',
  };
}
