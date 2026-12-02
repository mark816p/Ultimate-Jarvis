import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const APP_ALIASES = {
  notepad: { cmd: 'notepad.exe', process: 'notepad' },
  calculator: { cmd: 'calc.exe', process: 'CalculatorApp' },
  calc: { cmd: 'calc.exe', process: 'CalculatorApp' },
  chrome: { cmd: 'chrome', process: 'chrome' },
  'google chrome': { cmd: 'chrome', process: 'chrome' },
  edge: { cmd: 'msedge', process: 'msedge' },
  'microsoft edge': { cmd: 'msedge', process: 'msedge' },
  vscode: { cmd: 'code', process: 'Code' },
  'vs code': { cmd: 'code', process: 'Code' },
  code: { cmd: 'code', process: 'Code' },
  explorer: { cmd: 'explorer.exe', process: 'explorer' },
  'file explorer': { cmd: 'explorer.exe', process: 'explorer' },
  terminal: { cmd: 'wt.exe', process: 'WindowsTerminal' },
  'windows terminal': { cmd: 'wt.exe', process: 'WindowsTerminal' },
  powershell: { cmd: 'powershell.exe', process: 'powershell' },
  cmd: { cmd: 'cmd.exe', process: 'cmd' },
  paint: { cmd: 'mspaint.exe', process: 'mspaint' },
  settings: { cmd: 'ms-settings:', process: 'SystemSettings' },
  taskmgr: { cmd: 'taskmgr.exe', process: 'Taskmgr' },
  'task manager': { cmd: 'taskmgr.exe', process: 'Taskmgr' },
  obsidian: { cmd: 'obsidian:', process: 'Obsidian' },
  spotify: { cmd: 'spotify:', process: 'Spotify' },
  discord: { cmd: 'discord:', process: 'Discord' },
};

const PROTECTED_PROCESSES = new Set([
  'node',
  'explorer',
  'svchost',
  'csrss',
  'wininit',
  'services',
  'lsass',
  'system',
  'smss',
]);

function escapePsSingle(str) {
  return String(str || '').replace(/'/g, "''");
}

/**
 * Open a Windows desktop application by friendly alias, executable name, or Start Menu AppID.
 */
export async function openApp(appName, args = '') {
  const raw = String(appName || '').trim();
  if (!raw) throw new Error('Application name is required');
  const key = raw.toLowerCase();
  const alias = APP_ALIASES[key];

  if (alias) {
    if (alias.cmd.endsWith(':')) {
      spawn('cmd.exe', ['/c', 'start', '', alias.cmd], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return { launched: true, app: raw, target: alias.cmd };
    }

    const argList = args ? String(args).trim().split(/\s+/) : [];
    const psCmd =
      argList.length > 0
        ? `Start-Process -FilePath '${escapePsSingle(alias.cmd)}' -ArgumentList @(${argList
            .map((a) => `'${escapePsSingle(a)}'`)
            .join(',')})`
        : `Start-Process -FilePath '${escapePsSingle(alias.cmd)}'`;

    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
      timeout: 8000,
      windowsHide: true,
    });
    return { launched: true, app: raw, target: alias.cmd };
  }

  // Fallback: try Start-Process directly or resolve via Get-StartApps
  const safeName = escapePsSingle(raw);
  const psFallback = `
$target = '${safeName}'
try {
  Start-Process -FilePath $target -ErrorAction Stop
  Write-Output "DIRECT:$target"
} catch {
  $app = Get-StartApps | Where-Object { $_.Name -like "*$target*" } | Select-Object -First 1
  if ($null -ne $app) {
    Start-Process ("shell:AppsFolder\\" + $app.AppID)
    Write-Output ("STARTAPP:" + $app.Name)
  } else {
    throw "Could not find installed application matching '$target'"
  }
}`;

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-Command', psFallback],
    { timeout: 10000, windowsHide: true }
  );

  return {
    launched: true,
    app: raw,
    target: stdout.trim() || raw,
  };
}

/**
 * List visible desktop applications currently running on Windows.
 */
export async function listRunningApps() {
  const ps =
    "Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object ProcessName, Id, MainWindowTitle | ConvertTo-Json -Compress";
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], {
    timeout: 8000,
    windowsHide: true,
  });
  const text = stdout.trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list.map((p) => ({
    name: p.ProcessName,
    pid: p.Id,
    title: p.MainWindowTitle,
  }));
}

/**
 * Close a running desktop application by process name or alias.
 */
export async function closeApp(appName) {
  const raw = String(appName || '').trim();
  if (!raw) throw new Error('Application name is required');
  const alias = APP_ALIASES[raw.toLowerCase()];
  const procName = (alias?.process || raw).replace(/\.exe$/i, '');

  if (PROTECTED_PROCESSES.has(procName.toLowerCase())) {
    throw new Error(`Refusing to terminate protected system process "${procName}"`);
  }

  const ps = `
$procs = Get-Process -Name '${escapePsSingle(procName)}' -ErrorAction SilentlyContinue
if (-not $procs) { Write-Output 'NOT_RUNNING'; exit 0 }
$procs | Stop-Process -ErrorAction SilentlyContinue
Write-Output ("CLOSED:" + $procs.Count)`;

  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], {
    timeout: 8000,
    windowsHide: true,
  });
  const out = stdout.trim();
  return {
    app: procName,
    status: out === 'NOT_RUNNING' ? 'not_running' : 'closed',
    detail: out,
  };
}
