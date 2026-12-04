import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ENV, ROOT_DIR, getSettings } from './config.js';
import * as activeTasksManager from './activeTasksManager.js';
import * as codingEngine from './codingEngine.js';

/**
 * Execute a coding task via Claude Code CLI (`claude`), falling back seamlessly
 * to our built-in Claude Code-grade agentic coding loop (`code_glob`, `code_grep`,
 * `code_read`, `code_edit`, `code_write`, `code_bash`, `code_git`) if `claude` CLI
 * is unauthenticated or unavailable.
 */
export async function launchClaudeCodeTask({
  title,
  prompt,
  cwd,
  model,
  waitForCompletion = false,
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Coding prompt is required');

  const settings = getSettings();
  const targetModel = model || settings.geminiModel || 'gemini-flash-latest';

  let workingDir = ROOT_DIR;
  if (cwd && String(cwd).trim()) {
    const resolved = path.resolve(String(cwd).trim());
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      workingDir = resolved;
    }
  }

  const task = activeTasksManager.createTask({
    title: title || `Code Agent: ${cleanPrompt.slice(0, 64)}`,
    type: 'claude-code',
    model: targetModel,
    cwd: workingDir,
  });

  const runAgenticFallback = async (reason = null) => {
    if (reason) {
      activeTasksManager.appendLog(
        task.id,
        `[Coding Engine] Switching to built-in Claude Code-grade agentic engine (${reason})`
      );
    }
    const llmService = await import('./llmService.js');
    const boundTools = codingEngine.getCodingToolDefinitions().map((t) => ({
      ...t,
      execute: (args) => codingEngine.executeCodingTool(t.fnName, args, workingDir),
    }));

    const sysPrompt = `You are a Staff Software Engineer operating inside ${workingDir} with full Claude Code-grade tools (code_glob, code_grep, code_read, code_edit, code_write, code_bash, code_git).
Rules:
1. Explore with code_glob and code_grep first, and ALWAYS read target files with code_read before editing.
2. Prefer surgical edits via code_edit over full rewrites unless creating a new file.
3. Verify changes with code_bash (tests/build/syntax check) or code_git diff when appropriate.
4. Conclude with a concise summary of root cause, exact changes made, and verification results.`;

    const res = await llmService.chat({
      messages: [{ role: 'user', content: cleanPrompt }],
      source: 'claude_code_agent',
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

    activeTasksManager.appendLog(task.id, res.reply);
    return activeTasksManager.completeTask(task.id, res.reply);
  };

  const runCliOrFallback = async () => {
    if (process.env.ANTHROPIC_API_KEY) {
      activeTasksManager.appendLog(
        task.id,
        `[Claude Code CLI] Starting in ${workingDir}`
      );
      try {
        return await new Promise((resolve, reject) => {
          const child = spawn(
            'claude',
            ['-p', '--dangerously-skip-permissions', '--output-format', 'text'],
            {
              cwd: workingDir,
              env: { ...process.env, DISABLE_TELEMETRY: '1' },
              shell: true,
              windowsHide: true,
              stdio: ['pipe', 'pipe', 'pipe'],
            }
          );

          child.stdin.write(cleanPrompt);
          child.stdin.end();
          activeTasksManager.attachProcess(task.id, child.pid);

          let stdoutBuf = '';
          let stderrBuf = '';

          const signal = activeTasksManager.getAbortSignal(task.id);
          if (signal) {
            signal.addEventListener('abort', () => {
              try {
                child.kill('SIGTERM');
              } catch {}
            });
          }

          child.stdout?.on('data', (chunk) => {
            const txt = chunk.toString();
            stdoutBuf += txt;
            activeTasksManager.appendLog(task.id, txt);
          });

          child.stderr?.on('data', (chunk) => {
            stderrBuf += chunk.toString();
          });

          child.on('error', reject);
          child.on('close', (code) => {
            if (activeTasksManager.getTask(task.id)?.status === 'cancelled') {
              resolve(activeTasksManager.getTask(task.id));
              return;
            }
            if (code === 0 && stdoutBuf.trim()) {
              resolve(activeTasksManager.completeTask(task.id, stdoutBuf.trim()));
            } else {
              reject(new Error(stderrBuf.trim() || `Exit code ${code}`));
            }
          });
        });
      } catch (cliErr) {
        return await runAgenticFallback(cliErr.message.slice(0, 120));
      }
    }

    return await runAgenticFallback('native agentic coding engine active');
  };

  const runPromise = runCliOrFallback().catch((err) => {
    activeTasksManager.failTask(task.id, err.message);
    throw err;
  });

  if (!waitForCompletion) {
    runPromise.catch(() => {});
    return {
      taskId: task.id,
      status: 'running',
      model: targetModel,
      cwd: workingDir,
      message: `Coding agent task started in parallel (ID: ${task.id}) in ${workingDir}.`,
    };
  }

  return await runPromise;
}
