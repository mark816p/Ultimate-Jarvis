import * as appControl from './appControlService.js';
import * as browserControl from './browserControlService.js';
import * as claudeCodeService from './claudeCodeService.js';
import * as activeTasksManager from './activeTasksManager.js';
import { getSettings } from './config.js';

/**
 * Native J.A.R.V.I.S. capabilities exposed alongside MCP tools to both Gemini and OmniRoute models.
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
        'Run a coding, debugging, refactoring, or repository task using Claude Code routed through OmniRoute with the active selected OmniRoute model. Set background=true to run concurrently while continuing other work.',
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
        model: getSettings().omnirouteModel,
        waitForCompletion: wait,
      });
      return {
        ok: true,
        serverName: 'Claude Code',
        toolName: 'claude_code',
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
    default:
      return { ok: false, serverName: 'System', toolName: fnName, output: `Unknown native tool: ${fnName}` };
  }
}
