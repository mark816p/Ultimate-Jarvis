import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

if (process.platform !== 'win32') {
  console.log('[install-start-menu] Windows Start Menu shortcut skipped on non-Windows host.');
  process.exit(0);
}

const exePath = path.join(ROOT, 'src-tauri', 'target', 'release', 'jarvis.exe');
const iconPath = path.join(ROOT, 'src-tauri', 'icons', 'icon.ico');
const appData = process.env.APPDATA;

if (!appData) {
  throw new Error('APPDATA environment variable is not set.');
}

const startMenuDir = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
const shortcutPath = path.join(startMenuDir, 'J.A.R.V.I.S..lnk');

if (!fs.existsSync(exePath)) {
  throw new Error(`Desktop binary not found at ${exePath}. Run "npm run desktop:build" first.`);
}

const esc = (s) => s.replace(/'/g, "''");
const psScript = [
  `$WshShell = New-Object -ComObject WScript.Shell`,
  `$Shortcut = $WshShell.CreateShortcut('${esc(shortcutPath)}')`,
  `$Shortcut.TargetPath = '${esc(exePath)}'`,
  `$Shortcut.WorkingDirectory = '${esc(ROOT)}'`,
  `$Shortcut.IconLocation = '${esc(iconPath)},0'`,
  `$Shortcut.Description = 'J.A.R.V.I.S. AI Assistant'`,
  `$Shortcut.Save()`,
].join('; ');

execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
  stdio: 'inherit',
});

console.log(`[install-start-menu] Updated Start Menu shortcut: ${shortcutPath}`);
