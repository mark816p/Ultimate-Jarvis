import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as appControl from './appControlService.js';
import * as browserControl from './browserControlService.js';
import * as claudeCodeService from './claudeCodeService.js';
import * as backgroundCoding from './backgroundCoding.js';
import * as proactiveSpeech from './proactiveSpeech.js';
import * as codingEngine from './codingEngine.js';
import * as activeTasksManager from './activeTasksManager.js';
import * as mcpManager from './mcpManager.js';
import * as skillsManager from './skillsManager.js';
import * as taskScheduler from './taskScheduler.js';
import * as obsidianMemory from './obsidianMemory.js';
import { broadcastEvent } from './events.js';
import { CHAT_HISTORY_FILE, JARVIS_VOICES, getSettings, saveSettings } from './config.js';

const execFileAsync = promisify(execFile);

/**
 * Native J.A.R.V.I.S. capabilities exposed alongside MCP tools to both Gemini and OpenCode models.
 */
export function getNativeTools(dispatchAiTaskFn) {
  return [
    {
      fnName: 'jarvis__open_app',
      serverId: 'native',
      serverName: 'System',
      toolName: 'open_app',
      description:
        'Open a desktop application on Windows (e.g., chrome, edge, vscode, notepad, calculator, explorer, terminal, obsidian, spotify, discord, or any installed app).',
      inputSchema: {
        type: 'object',
        properties: {
          appName: { type: 'string', description: 'Application name or alias to launch' },
          args: { type: 'string', description: 'Optional command-line arguments or file path' },
        },
        required: ['appName'],
      },
    },
    {
      fnName: 'jarvis__list_running_apps',
      serverId: 'native',
      serverName: 'System',
      toolName: 'list_running_apps',
      description: 'List desktop applications currently open with visible windows on Windows.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      fnName: 'jarvis__close_app',
      serverId: 'native',
      serverName: 'System',
      toolName: 'close_app',
      description: 'Close a running desktop application by name (e.g., notepad, calculator, chrome).',
      inputSchema: {
        type: 'object',
        properties: {
          appName: { type: 'string', description: 'Application name or process name to close' },
        },
        required: ['appName'],
      },
    },
    {
      fnName: 'jarvis__browser_open',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_open',
      description:
        'Open or navigate the controlled browser window to a URL and return the page title and text summary.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL to open (e.g. https://github.com)' },
        },
        required: ['url'],
      },
    },
    {
      fnName: 'jarvis__browser_click',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_click',
      description: 'Click an element in the controlled browser by CSS selector or visible text.',
      inputSchema: {
        type: 'object',
        properties: {
          selector: { type: 'string', description: 'Optional CSS selector' },
          text: { type: 'string', description: 'Optional visible button/link text' },
        },
      },
    },
    {
      fnName: 'jarvis__browser_type',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_type',
      description: 'Type text into an input or search box in the controlled browser.',
      inputSchema: {
        type: 'object',
        properties: {
          selector: { type: 'string', description: 'Optional CSS selector for the input' },
          text: { type: 'string', description: 'Text to type' },
          pressEnter: { type: 'boolean', description: 'Whether to press Enter afterwards (default true)' },
        },
        required: ['text'],
      },
    },
    {
      fnName: 'jarvis__browser_read_page',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_read_page',
      description: 'Read the current URL, title, visible text, and top links from the controlled browser.',
      inputSchema: {
        type: 'object',
        properties: {
          maxChars: { type: 'number', description: 'Max text length to return (default 3500)' },
        },
      },
    },
    {
      fnName: 'jarvis__browser_scroll',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_scroll',
      description: 'Scroll the controlled browser page up or down.',
      inputSchema: {
        type: 'object',
        properties: {
          direction: { type: 'string', enum: ['up', 'down'], description: 'Scroll direction' },
          amount: { type: 'number', description: 'Pixels to scroll (default 650)' },
        },
      },
    },
    {
      fnName: 'jarvis__browser_close',
      serverId: 'native',
      serverName: 'Browser',
      toolName: 'browser_close',
      description: 'Close the controlled browser window.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      fnName: 'jarvis__claude_code',
      serverId: 'native',
      serverName: 'Claude Code',
      toolName: 'claude_code',
      description:
        'Run a coding, debugging, refactoring, or repository task using Claude Code routed through OpenCode with the active selected OpenCode model. Set background=true to run concurrently while continuing other work.',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Clear coding or analysis prompt for Claude Code' },
          cwd: { type: 'string', description: 'Optional working directory path' },
          title: { type: 'string', description: 'Short task title shown in the Active Tasks tab' },
          background: {
            type: 'boolean',
            description: 'If true (default), launch in background so multiple tasks run concurrently',
          },
        },
        required: ['prompt'],
      },
    },
    {
      fnName: 'jarvis__background_code',
      serverId: 'native',
      serverName: 'Background Coder',
      toolName: 'background_code',
      description:
        'Dispatch a coding, debugging, refactoring, or planning task in the background so you can immediately reply to the user (e.g. "On that, sir.") without blocking. When finished, Jarvis automatically speaks the result or asks any clarifying question aloud.',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Full coding or planning task prompt' },
          title: { type: 'string', description: 'Short task title for Active Tasks' },
          cwd: { type: 'string', description: 'Optional working directory path' },
          askFollowUpAfterPlan: {
            type: 'boolean',
            description: 'Set true if the task should plan first and ask the user a clarifying question aloud',
          },
        },
        required: ['prompt'],
      },
    },
    {
      fnName: 'jarvis__speak_proactive',
      serverId: 'native',
      serverName: 'Proactive Voice',
      toolName: 'speak_proactive',
      description:
        'Speak an unprompted message aloud to the user and record it in chat (e.g. to announce progress, ask a clarifying question after planning, or alert the user).',
      inputSchema: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Exact concise message for Jarvis to speak aloud' },
          reason: { type: 'string', description: 'Short reason tag (e.g. planning_question, update, alert)' },
          askFollowUp: {
            type: 'boolean',
            description: 'If true, opens the microphone follow-up window so the user can reply immediately without saying the wake word',
          },
        },
        required: ['text'],
      },
    },
    {
      fnName: 'jarvis__dispatch_parallel_task',
      serverId: 'native',
      serverName: 'Parallel AI',
      toolName: 'dispatch_parallel_task',
      description:
        'Dispatch a standalone AI research, writing, or analysis task in the background so multiple tasks execute concurrently and appear live in the Active Tasks tab.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short task title' },
          prompt: { type: 'string', description: 'Full task prompt' },
        },
        required: ['title', 'prompt'],
      },
    },
    {
      fnName: 'jarvis__navigate_tab',
      serverId: 'native',
      serverName: 'App UI',
      toolName: 'navigate_tab',
      description:
        'Switch the J.A.R.V.I.S. interface to a specific tab or view (team = Primary Employee Agents & Channels Workspace, chat = Chat, hud = Voice Orb HUD, active = Active Tasks, tasks = Tasks & Schedules, stats = Statistics, memory = Obsidian Memory Vault, tools = MCP Servers & Skills).',
      inputSchema: {
        type: 'object',
        properties: {
          tab: {
            type: 'string',
            enum: ['team', 'chat', 'hud', 'active', 'tasks', 'stats', 'memory', 'tools'],
            description: 'Target tab ID',
          },
          subTab: {
            type: 'string',
            enum: ['mcp', 'skills'],
            description: 'Optional sub-tab when navigating to tools',
          },
        },
        required: ['tab'],
      },
    },
    ...codingEngine.getCodingToolDefinitions(),
    {
      fnName: 'jarvis__mcp_manage',
      serverId: 'native',
      serverName: 'MCP',
      toolName: 'mcp_manage',
      description:
        'List, connect, disconnect, or add MCP servers (e.g., "connect me to Gmail MCP", "list MCP servers", "disconnect Notion").',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'connect', 'disconnect', 'add'],
            description: 'Action to perform',
          },
          serverName: {
            type: 'string',
            description: 'MCP server name or partial match (e.g. "gmail", "github")',
          },
          transport: {
            type: 'string',
            enum: ['stdio', 'http'],
            description: 'Transport for adding a new MCP server',
          },
          command: { type: 'string', description: 'Command when adding a stdio server' },
          args: {
            type: 'array',
            items: { type: 'string' },
            description: 'Command args when adding a stdio server',
          },
          url: { type: 'string', description: 'Endpoint URL when adding an HTTP server' },
        },
        required: ['action'],
      },
    },
    {
      fnName: 'jarvis__skills_manage',
      serverId: 'native',
      serverName: 'Skills',
      toolName: 'skills_manage',
      description: 'List, enable, disable, pin, or unpin J.A.R.V.I.S. skills by name or slug.',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'enable', 'disable', 'pin', 'unpin'],
            description: 'Skill action',
          },
          skillName: { type: 'string', description: 'Skill name or slug to match' },
        },
        required: ['action'],
      },
    },
    {
      fnName: 'jarvis__tasks_manage',
      serverId: 'native',
      serverName: 'Tasks',
      toolName: 'tasks_manage',
      description:
        'List, create, complete, reopen, enable, disable, run, or delete directive tasks and scheduled automations.',
      inputSchema: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['task', 'schedule'],
            description: 'Whether operating on a to-do task or a scheduled automation',
          },
          action: {
            type: 'string',
            enum: ['list', 'create', 'complete', 'reopen', 'enable', 'disable', 'run', 'delete'],
            description: 'Action to perform',
          },
          title: { type: 'string', description: 'Task title or schedule name (used for create or matching)' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'], description: 'Task priority' },
          dueDate: { type: 'string', description: 'Optional due date (YYYY-MM-DD)' },
          prompt: { type: 'string', description: 'Automation prompt for schedules' },
          scheduleType: { type: 'string', enum: ['interval', 'daily', 'once'] },
          intervalMinutes: { type: 'number' },
          dailyTime: { type: 'string', description: 'HH:MM 24h time for daily schedules' },
        },
        required: ['kind', 'action'],
      },
    },
    {
      fnName: 'jarvis__memory_manage',
      serverId: 'native',
      serverName: 'Memory',
      toolName: 'memory_manage',
      description: 'List, search, read, write, or delete notes in the Obsidian Memory Vault.',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'search', 'read', 'write', 'delete'],
            description: 'Memory operation',
          },
          query: { type: 'string', description: 'Search query' },
          path: { type: 'string', description: 'Note relative path (e.g. Memory/Facts.md)' },
          content: { type: 'string', description: 'Markdown content when writing a note' },
        },
        required: ['action'],
      },
    },
    {
      fnName: 'jarvis__settings_control',
      serverId: 'native',
      serverName: 'Settings',
      toolName: 'settings_control',
      description:
        'Update J.A.R.V.I.S. settings via speech or chat: switch provider (auto/opencode/gemini), model, voice (Daniel/George/Brian), auto-speak, voice speed/preset, wake word on/off, or clear chat history.',
      inputSchema: {
        type: 'object',
        properties: {
          provider: { type: 'string', enum: ['auto', 'opencode', 'gemini'] },
          opencodeModel: { type: 'string' },
          geminiModel: { type: 'string' },
          voiceName: { type: 'string', description: 'Voice name such as Daniel, George, or Brian' },
          voiceAutoSpeak: { type: 'boolean' },
          voiceSpeed: { type: 'number', description: 'Speech speed between 0.75 and 1.20' },
          voicePreset: { type: 'string', enum: ['natural', 'cinematic', 'crisp'] },
          wakeWordEnabled: { type: 'boolean' },
          clearChat: { type: 'boolean', description: 'Set true to clear the current chat history' },
        },
      },
    },
    {
      fnName: 'jarvis__get_weather',
      serverId: 'native',
      serverName: 'Weather',
      toolName: 'get_weather',
      description:
        'Fetch live current weather, temperature, wind, humidity, and 3-day forecast for a city (or auto-locate via IP if city is omitted).',
      inputSchema: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'City name (e.g. "London", "Mumbai", "New York"). Optional.' },
        },
      },
    },
    {
      fnName: 'jarvis__web_search_info',
      serverId: 'native',
      serverName: 'Knowledge',
      toolName: 'web_search_info',
      description:
        'Look up live factual information from Wikipedia and DuckDuckGo Instant Answers without opening a browser.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search topic or question' },
        },
        required: ['query'],
      },
    },
    {
      fnName: 'jarvis__system_diagnostics',
      serverId: 'native',
      serverName: 'System',
      toolName: 'system_diagnostics',
      description:
        'Get real live host diagnostics: CPU load, RAM usage, disk free/total GB, battery charge, hostname, and uptime.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      fnName: 'jarvis__clipboard_manage',
      serverId: 'native',
      serverName: 'Clipboard',
      toolName: 'clipboard_manage',
      description: 'Read the current Windows clipboard text or write text into the clipboard.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['read', 'write'] },
          text: { type: 'string', description: 'Text to copy to clipboard when action is write' },
        },
        required: ['action'],
      },
    },
  ];
}

export async function executeNativeTool(fnName, args = {}, dispatchAiTaskFn) {
  switch (fnName) {
    case 'jarvis__open_app': {
      const res = await appControl.openApp(args.appName, args.args);
      return { ok: true, serverName: 'System', toolName: 'open_app', output: JSON.stringify(res) };
    }
    case 'jarvis__list_running_apps': {
      const apps = await appControl.listRunningApps();
      return { ok: true, serverName: 'System', toolName: 'list_running_apps', output: JSON.stringify(apps) };
    }
    case 'jarvis__close_app': {
      const res = await appControl.closeApp(args.appName);
      return { ok: true, serverName: 'System', toolName: 'close_app', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_open': {
      const res = await browserControl.browserOpen(args.url);
      return { ok: true, serverName: 'Browser', toolName: 'browser_open', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_click': {
      const res = await browserControl.browserClick(args);
      return { ok: true, serverName: 'Browser', toolName: 'browser_click', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_type': {
      const res = await browserControl.browserType(args);
      return { ok: true, serverName: 'Browser', toolName: 'browser_type', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_read_page': {
      const res = await browserControl.browserReadPage(args.maxChars);
      return { ok: true, serverName: 'Browser', toolName: 'browser_read_page', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_scroll': {
      const res = await browserControl.browserScroll(args);
      return { ok: true, serverName: 'Browser', toolName: 'browser_scroll', output: JSON.stringify(res) };
    }
    case 'jarvis__browser_close': {
      const res = await browserControl.browserClose();
      return { ok: true, serverName: 'Browser', toolName: 'browser_close', output: JSON.stringify(res) };
    }
    case 'jarvis__claude_code': {
      const wait = args.background === false;
      const res = await claudeCodeService.launchClaudeCodeTask({
        title: args.title,
        prompt: args.prompt,
        cwd: args.cwd,
        model: getSettings().opencodeModel,
        waitForCompletion: wait,
      });
      return {
        ok: true,
        serverName: 'Claude Code',
        toolName: 'claude_code',
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__background_code': {
      const res = backgroundCoding.dispatchBackgroundCoding({
        prompt: args.prompt,
        title: args.title,
        workingDir: args.cwd,
        notifyOnDone: true,
        askFollowUpAfterPlan: Boolean(args.askFollowUpAfterPlan),
      });
      return {
        ok: true,
        serverName: 'Background Coder',
        toolName: 'background_code',
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__speak_proactive': {
      const res = await proactiveSpeech.speakProactively(args.text, {
        reason: args.reason || 'assistant_proactive',
        askFollowUp: Boolean(args.askFollowUp),
        recordInChat: true,
      });
      return {
        ok: true,
        serverName: 'Proactive Voice',
        toolName: 'speak_proactive',
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__dispatch_parallel_task': {
      if (!dispatchAiTaskFn) {
        throw new Error('Background AI dispatcher unavailable');
      }
      const res = dispatchAiTaskFn({ title: args.title, prompt: args.prompt });
      return {
        ok: true,
        serverName: 'Parallel AI',
        toolName: 'dispatch_parallel_task',
        output: JSON.stringify(res),
      };
    }
    case 'jarvis__navigate_tab': {
      let tab = String(args.tab || 'team').toLowerCase();
      if (tab === 'orb') tab = 'hud';
      if (tab === 'employees' || tab === 'agents') tab = 'team';
      const valid = ['team', 'chat', 'hud', 'active', 'tasks', 'stats', 'memory', 'tools'];
      if (!valid.includes(tab)) {
        throw new Error(`Invalid tab "${tab}". Valid tabs: ${valid.join(', ')}`);
      }
      const subTab = args.subTab === 'skills' ? 'skills' : args.subTab === 'mcp' ? 'mcp' : undefined;
      broadcastEvent('ui_navigate', { tab, subTab });
      return {
        ok: true,
        serverName: 'App UI',
        toolName: 'navigate_tab',
        output: JSON.stringify({ navigated: true, tab, subTab: subTab || null }),
      };
    }
    case 'jarvis__mcp_manage': {
      const action = String(args.action || 'list').toLowerCase();
      const servers = mcpManager.listServers();
      const findServer = (q) => {
        const needle = String(q || '').trim().toLowerCase();
        if (!needle) return null;
        return (
          servers.find((s) => s.id.toLowerCase() === needle) ||
          servers.find((s) => s.name.toLowerCase() === needle) ||
          servers.find((s) => s.name.toLowerCase().includes(needle))
        );
      };

      if (action === 'list') {
        return {
          ok: true,
          serverName: 'MCP',
          toolName: 'mcp_manage',
          output: JSON.stringify(
            servers.map((s) => ({
              id: s.id,
              name: s.name,
              transport: s.transport,
              status: s.status,
              toolCount: s.tools?.length || 0,
            }))
          ),
        };
      }

      if (action === 'add') {
        const added = mcpManager.addServer({
          name: args.serverName,
          transport: args.transport || (args.url ? 'http' : 'stdio'),
          command: args.command,
          args: args.args,
          url: args.url,
          enabled: true,
        });
        const connected = await mcpManager.connectServer(added.id);
        return {
          ok: true,
          serverName: 'MCP',
          toolName: 'mcp_manage',
          output: JSON.stringify({ added: true, name: connected.name, status: connected.status, tools: connected.tools?.length || 0 }),
        };
      }

      const target = findServer(args.serverName);
      if (!target) {
        if (action === 'connect' && (args.command || args.url)) {
          const added = mcpManager.addServer({
            name: args.serverName || 'Custom MCP',
            transport: args.url ? 'http' : 'stdio',
            command: args.command,
            args: args.args,
            url: args.url,
            enabled: true,
          });
          const connected = await mcpManager.connectServer(added.id);
          return {
            ok: true,
            serverName: 'MCP',
            toolName: 'mcp_manage',
            output: JSON.stringify({ addedAndConnected: true, name: connected.name, status: connected.status }),
          };
        }
        return {
          ok: false,
          serverName: 'MCP',
          toolName: 'mcp_manage',
          output: JSON.stringify({
            error: `No configured MCP server matching "${args.serverName || ''}".`,
            configuredServers: servers.map((s) => ({ name: s.name, status: s.status })),
            hint: 'Provide command or url to register it, or open MCP & Skills (tools tab) to configure.',
          }),
        };
      }

      if (action === 'connect') {
        const res = await mcpManager.connectServer(target.id);
        return {
          ok: true,
          serverName: 'MCP',
          toolName: 'mcp_manage',
          output: JSON.stringify({ connected: true, name: res.name, status: res.status, toolCount: res.tools?.length || 0 }),
        };
      }

      if (action === 'disconnect') {
        const res = await mcpManager.disconnectServer(target.id);
        return {
          ok: true,
          serverName: 'MCP',
          toolName: 'mcp_manage',
          output: JSON.stringify({ disconnected: true, name: res.name, status: res.status }),
        };
      }

      throw new Error(`Unsupported MCP action: ${action}`);
    }
    case 'jarvis__skills_manage': {
      const action = String(args.action || 'list').toLowerCase();
      const skills = skillsManager.listSkills();
      if (action === 'list') {
        return {
          ok: true,
          serverName: 'Skills',
          toolName: 'skills_manage',
          output: JSON.stringify(
            skills.map((s) => ({ id: s.id, slug: s.slug, name: s.name, enabled: s.enabled, pinned: s.pinned }))
          ),
        };
      }
      const needle = String(args.skillName || '').trim().toLowerCase();
      const target =
        skills.find((s) => s.slug.toLowerCase() === needle || s.name.toLowerCase() === needle) ||
        skills.find((s) => s.slug.toLowerCase().includes(needle) || s.name.toLowerCase().includes(needle));
      if (!target) {
        throw new Error(`No skill matching "${args.skillName || ''}" found.`);
      }
      const patch = {};
      if (action === 'enable') patch.enabled = true;
      else if (action === 'disable') patch.enabled = false;
      else if (action === 'pin') {
        patch.enabled = true;
        patch.pinned = true;
      } else if (action === 'unpin') patch.pinned = false;
      const updated = skillsManager.setSkillState(target.id, patch);
      return {
        ok: true,
        serverName: 'Skills',
        toolName: 'skills_manage',
        output: JSON.stringify({ name: updated.name, slug: updated.slug, enabled: updated.enabled, pinned: updated.pinned }),
      };
    }
    case 'jarvis__tasks_manage': {
      const kind = args.kind === 'schedule' ? 'schedule' : 'task';
      const action = String(args.action || 'list').toLowerCase();
      if (kind === 'task') {
        const tasks = taskScheduler.listTasks();
        if (action === 'list') {
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(tasks) };
        }
        if (action === 'create') {
          const created = taskScheduler.createTask({
            title: args.title,
            priority: args.priority || 'medium',
            dueDate: args.dueDate || null,
          });
          broadcastEvent('tasks_updated', { kind: 'task', action: 'create' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(created) };
        }
        const needle = String(args.title || '').trim().toLowerCase();
        const match = tasks.find((t) => t.title.toLowerCase().includes(needle));
        if (!match) throw new Error(`No task matching "${args.title || ''}" found.`);
        if (action === 'complete') {
          const upd = taskScheduler.updateTask(match.id, { status: 'done' });
          broadcastEvent('tasks_updated', { kind: 'task', action: 'complete' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(upd) };
        }
        if (action === 'reopen') {
          const upd = taskScheduler.updateTask(match.id, { status: 'pending' });
          broadcastEvent('tasks_updated', { kind: 'task', action: 'reopen' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(upd) };
        }
        if (action === 'delete') {
          const del = taskScheduler.deleteTask(match.id);
          broadcastEvent('tasks_updated', { kind: 'task', action: 'delete' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify({ deleted: match.title, ...del }) };
        }
        throw new Error(`Unsupported task action: ${action}`);
      } else {
        const schedules = taskScheduler.listSchedules();
        if (action === 'list') {
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(schedules) };
        }
        if (action === 'create') {
          const created = taskScheduler.createSchedule({
            name: args.title,
            prompt: args.prompt || args.title,
            scheduleType: args.scheduleType || 'interval',
            intervalMinutes: args.intervalMinutes || 60,
            dailyTime: args.dailyTime || '09:00',
          });
          broadcastEvent('tasks_updated', { kind: 'schedule', action: 'create' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(created) };
        }
        const needle = String(args.title || '').trim().toLowerCase();
        const match = schedules.find((s) => s.name.toLowerCase().includes(needle));
        if (!match) throw new Error(`No schedule matching "${args.title || ''}" found.`);
        if (action === 'enable' || action === 'disable') {
          const upd = taskScheduler.updateSchedule(match.id, { enabled: action === 'enable' });
          broadcastEvent('tasks_updated', { kind: 'schedule', action });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(upd) };
        }
        if (action === 'run') {
          const ran = await taskScheduler.runScheduleNow(match.id);
          broadcastEvent('tasks_updated', { kind: 'schedule', action: 'run' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify(ran) };
        }
        if (action === 'delete') {
          const del = taskScheduler.deleteSchedule(match.id);
          broadcastEvent('tasks_updated', { kind: 'schedule', action: 'delete' });
          return { ok: true, serverName: 'Tasks', toolName: 'tasks_manage', output: JSON.stringify({ deleted: match.name, ...del }) };
        }
        throw new Error(`Unsupported schedule action: ${action}`);
      }
    }
    case 'jarvis__memory_manage': {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') {
        return { ok: true, serverName: 'Memory', toolName: 'memory_manage', output: JSON.stringify(obsidianMemory.listNotes()) };
      }
      if (action === 'search') {
        return { ok: true, serverName: 'Memory', toolName: 'memory_manage', output: JSON.stringify(obsidianMemory.searchNotes(args.query || '')) };
      }
      if (action === 'read') {
        return { ok: true, serverName: 'Memory', toolName: 'memory_manage', output: JSON.stringify(obsidianMemory.readNote(args.path || 'Memory/Facts.md')) };
      }
      if (action === 'write') {
        return { ok: true, serverName: 'Memory', toolName: 'memory_manage', output: JSON.stringify(obsidianMemory.writeNote(args.path, args.content || '')) };
      }
      if (action === 'delete') {
        return { ok: true, serverName: 'Memory', toolName: 'memory_manage', output: JSON.stringify(obsidianMemory.deleteNote(args.path)) };
      }
      throw new Error(`Unsupported memory action: ${action}`);
    }
    case 'jarvis__settings_control': {
      const patch = {};
      if (args.provider) patch.provider = args.provider;
      if (args.opencodeModel) patch.opencodeModel = args.opencodeModel;
      if (args.geminiModel) patch.geminiModel = args.geminiModel;
      if (args.voiceName) {
        const needle = String(args.voiceName).trim().toLowerCase();
        const foundVoice = JARVIS_VOICES.find((v) => v.name.toLowerCase().includes(needle));
        if (foundVoice) patch.voiceId = foundVoice.id;
      }
      if (typeof args.voiceAutoSpeak === 'boolean') patch.voiceAutoSpeak = args.voiceAutoSpeak;
      if (typeof args.voiceSpeed === 'number') {
        patch.voiceSpeed = Math.min(1.2, Math.max(0.75, args.voiceSpeed));
      }
      if (args.voicePreset) patch.voicePreset = args.voicePreset;
      if (typeof args.wakeWordEnabled === 'boolean') patch.wakeWordEnabled = args.wakeWordEnabled;

      const updated = Object.keys(patch).length > 0 ? saveSettings(patch) : getSettings();
      if ('wakeWordEnabled' in patch) {
        const wakeMod = await import('./wakeWordService.js');
        await wakeMod.applySettings(updated).catch(() => {});
      }
      if (Object.keys(patch).length > 0) {
        broadcastEvent('settings_updated', updated);
      }
      if (args.clearChat) {
        const convMod = await import('./conversationStore.js');
        convMod.clearActiveConversation();
      }
      return {
        ok: true,
        serverName: 'Settings',
        toolName: 'settings_control',
        output: JSON.stringify({ updated, clearedChat: Boolean(args.clearChat) }),
      };
    }
    case 'jarvis__get_weather': {
      let city = String(args.city || '').trim();
      let lat = null;
      let lon = null;
      let resolvedName = city;

      if (city) {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&format=json`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (geoRes.ok) {
          const geo = await geoRes.json();
          const hit = geo.results?.[0];
          if (hit) {
            lat = hit.latitude;
            lon = hit.longitude;
            resolvedName = [hit.name, hit.admin1, hit.country].filter(Boolean).join(', ');
          }
        }
      } else {
        const ipRes = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (ipRes?.ok) {
          const ip = await ipRes.json();
          lat = ip.latitude;
          lon = ip.longitude;
          resolvedName = [ip.city, ip.region, ip.country_name].filter(Boolean).join(', ');
        }
      }

      if (lat == null || lon == null) {
        throw new Error(`Could not resolve coordinates for "${city || 'current location'}"`);
      }

      const wxRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!wxRes.ok) throw new Error(`Weather API HTTP ${wxRes.status}`);
      const wx = await wxRes.json();
      const WMO = {
        0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
        45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 61: 'Light rain',
        63: 'Moderate rain', 65: 'Heavy rain', 71: 'Snow', 80: 'Rain showers', 95: 'Thunderstorm',
      };
      const cur = wx.current || {};
      const out = {
        location: resolvedName,
        condition: WMO[cur.weather_code] || `Weather code ${cur.weather_code}`,
        temperatureC: cur.temperature_2m,
        feelsLikeC: cur.apparent_temperature,
        humidityPct: cur.relative_humidity_2m,
        windKmh: cur.wind_speed_10m,
        forecast3Day: (wx.daily?.time || []).map((day, idx) => ({
          date: day,
          minC: wx.daily.temperature_2m_min?.[idx],
          maxC: wx.daily.temperature_2m_max?.[idx],
          precipPct: wx.daily.precipitation_probability_max?.[idx],
        })),
      };
      return { ok: true, serverName: 'Weather', toolName: 'get_weather', output: JSON.stringify(out) };
    }
    case 'jarvis__web_search_info': {
      const q = String(args.query || '').trim();
      if (!q) throw new Error('query is required');
      const [ddgRes, wikiSearchRes] = await Promise.all([
        fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`, {
          signal: AbortSignal.timeout(6000),
        }).catch(() => null),
        fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=2&format=json`,
          { signal: AbortSignal.timeout(6000) }
        ).catch(() => null),
      ]);

      const ddg = ddgRes?.ok ? await ddgRes.json().catch(() => ({})) : {};
      let wikiSummary = null;
      if (wikiSearchRes?.ok) {
        const ws = await wikiSearchRes.json().catch(() => null);
        const topTitle = ws?.[1]?.[0];
        if (topTitle) {
          const sumRes = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`,
            { signal: AbortSignal.timeout(5000) }
          ).catch(() => null);
          if (sumRes?.ok) {
            const sumData = await sumRes.json().catch(() => null);
            if (sumData?.extract) {
              wikiSummary = { title: sumData.title, extract: sumData.extract.slice(0, 700), url: sumData.content_urls?.desktop?.page };
            }
          }
        }
      }

      const related = (ddg.RelatedTopics || [])
        .filter((t) => t?.Text)
        .slice(0, 4)
        .map((t) => t.Text);

      return {
        ok: true,
        serverName: 'Knowledge',
        toolName: 'web_search_info',
        output: JSON.stringify({
          query: q,
          abstract: ddg.AbstractText || null,
          abstractSource: ddg.AbstractSource || null,
          relatedTopics: related,
          wikipedia: wikiSummary,
        }),
      };
    }
    case 'jarvis__system_diagnostics': {
      const totalMemGb = (os.totalmem() / 1073741824).toFixed(1);
      const freeMemGb = (os.freemem() / 1073741824).toFixed(1);
      const ramPct = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
      let disks = [];
      let battery = null;
      if (process.platform === 'win32') {
        try {
          const { stdout } = await execFileAsync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID, @{N="FreeGB";E={[math]::Round($_.FreeSpace/1GB,1)}}, @{N="SizeGB";E={[math]::Round($_.Size/1GB,1)}} | ConvertTo-Json -Compress',
            ],
            { windowsHide: true, timeout: 4000 }
          );
          const parsed = JSON.parse(stdout || '[]');
          disks = Array.isArray(parsed) ? parsed : [parsed];
        } catch {}
        try {
          const { stdout } = await execFileAsync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              '$b = Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus; if ($b) { $b | ConvertTo-Json -Compress }',
            ],
            { windowsHide: true, timeout: 3000 }
          );
          if (stdout?.trim()) battery = JSON.parse(stdout);
        } catch {}
      }
      return {
        ok: true,
        serverName: 'System',
        toolName: 'system_diagnostics',
        output: JSON.stringify({
          hostname: os.hostname(),
          platform: `${os.platform()} ${os.release()}`,
          cpuCores: os.cpus().length,
          uptimeMinutes: Math.round(os.uptime() / 60),
          memory: { usedPct: ramPct, freeGb: Number(freeMemGb), totalGb: Number(totalMemGb) },
          disks,
          battery,
        }),
      };
    }
    case 'jarvis__clipboard_manage': {
      if (process.platform !== 'win32') {
        throw new Error('Clipboard tool is only implemented on Windows');
      }
      if (args.action === 'read') {
        const { stdout } = await execFileAsync(
          'powershell',
          ['-NoProfile', '-Command', 'Get-Clipboard -Raw'],
          { windowsHide: true, timeout: 3000 }
        );
        return {
          ok: true,
          serverName: 'Clipboard',
          toolName: 'clipboard_manage',
          output: JSON.stringify({ text: (stdout || '').slice(0, 4000) }),
        };
      }
      if (args.action === 'write') {
        const txt = String(args.text || '');
        const b64 = Buffer.from(txt, 'utf8').toString('base64');
        await execFileAsync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `$t = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')); Set-Clipboard -Value $t`,
          ],
          { windowsHide: true, timeout: 3000 }
        );
        return {
          ok: true,
          serverName: 'Clipboard',
          toolName: 'clipboard_manage',
          output: JSON.stringify({ copiedChars: txt.length }),
        };
      }
      throw new Error(`Unsupported clipboard action: ${args.action}`);
    }
    default: {
      const codingRes = await codingEngine.executeCodingTool(fnName, args);
      if (codingRes) return codingRes;
      return { ok: false, serverName: 'System', toolName: fnName, output: `Unknown native tool: ${fnName}` };
    }
  }
}
