import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ENV, ROOT_DIR, getSettings } from './config.js';
import * as activeTasksManager from './activeTasksManager.js';
import * as omnirouteManager from './omnirouteManager.js';

/**
 * Execute a coding task via Claude Code CLI (`claude`) routed through OmniRoute
 * using the currently selected OmniRoute model. Supports parallel background execution.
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
  const targetModel = model || settings.omnirouteModel || 'agy/gemini-3-flash';

  let workingDir = ROOT_DIR;
  if (cwd && String(cwd).trim()) {
    const resolved = path.resolve(String(cwd).trim());
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      workingDir = resolved;
    }
  }

  const omniStatus = await omnirouteManager.refreshStatus();
  if (omniStatus.status !== 'running') {
    await omnirouteManager.ensureOmniroute();
  }

  const task = activeTasksManager.createTask({
    title: title || `Claude Code: ${cleanPrompt.slice(0, 64)}`,
    type: 'claude-code',
    model: targetModel,
    cwd: workingDir,
  });

  activeTasksManager.appendLog(
    task.id,
    `[Claude Code] Starting in ${workingDir} with OmniRoute model ${targetModel}`
  );

  const args = [
    '-p',
    '--model',
    targetModel,
    '--dangerously-skip-permissions',
    '--output-format',
    'text',
  ];

  const env = {
    ...process.env,
    ANTHROPIC_BASE_URL: ENV.OMNIROUTE_URL,
    ANTHROPIC_AUTH_TOKEN: ENV.OMNIROUTE_API_KEY,
    CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT: '1',
    DISABLE_TELEMETRY: '1',
  };

  const runPromise = new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      cwd: workingDir,
      env,
      shell: true,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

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
      const txt = chunk.toString();
      stderrBuf += txt;
      const filtered = txt
        .split(/\r?\n/)
        .filter((l) => l.trim() && !l.includes('unrecognized_model') && !l.includes('modelPicker row'))
        .join('\n');
      if (filtered) {
        activeTasksManager.appendLog(task.id, `[stderr] ${filtered}`);
      }
    });

    child.on('error', (err) => {
      const failed = activeTasksManager.failTask(task.id, err.message);
      reject(new Error(failed?.error || err.message));
    });

    child.on('close', (code) => {
      const finalOut = stdoutBuf.trim() || stderrBuf.trim();
      if (activeTasksManager.getTask(task.id)?.status === 'cancelled') {
        resolve(activeTasksManager.getTask(task.id));
        return;
      }
      if (code === 0) {
        const done = activeTasksManager.completeTask(task.id, finalOut || 'Completed.');
        resolve(done);
      } else {
        const failed = activeTasksManager.failTask(
          task.id,
          finalOut || `Claude Code exited with code ${code}`
        );
        reject(new Error(failed?.error || `Exit code ${code}`));
      }
    });
  });

  if (!waitForCompletion) {
    runPromise.catch(() => {});
    return {
      taskId: task.id,
      status: 'running',
      model: targetModel,
      cwd: workingDir,
      message: `Claude Code task started in parallel (ID: ${task.id}) using ${targetModel}.`,
    };
  }

  return await runPromise;
}
