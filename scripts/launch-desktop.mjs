import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const distHtml = path.join(ROOT, 'dist', 'index.html');
const exePath = path.join(ROOT, 'src-tauri', 'target', 'release', 'jarvis.exe');

if (!fs.existsSync(distHtml)) {
  console.log('[JARVIS Desktop] Building frontend bundle...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
}

if (!fs.existsSync(exePath)) {
  console.log('[JARVIS Desktop] Compiling native Tauri v2 shell (first build may take a minute)...');
  execFileSync('cargo', ['build', '--release', '--manifest-path', 'src-tauri/Cargo.toml'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

console.log('[JARVIS Desktop] Launching native J.A.R.V.I.S. window...');
const child = spawn(exePath, [], {
  cwd: ROOT,
  detached: true,
  stdio: 'ignore',
  windowsHide: false,
  env: {
    ...process.env,
    JARVIS_ROOT: ROOT,
  },
});
child.unref();
