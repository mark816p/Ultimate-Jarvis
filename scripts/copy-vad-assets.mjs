import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const VAD_DIST = path.join(ROOT, 'node_modules', '@ricky0123', 'vad-web', 'dist');
const ORT_DIST = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const TARGET_DIR = path.join(ROOT, 'client', 'public', 'vad');

fs.mkdirSync(TARGET_DIR, { recursive: true });

const vadFiles = [
  'vad.worklet.bundle.min.js',
  'silero_vad_v5.onnx',
  'silero_vad_legacy.onnx',
];

let copied = 0;
for (const file of vadFiles) {
  const src = path.join(VAD_DIST, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(TARGET_DIR, file));
    copied += 1;
  } else {
    console.warn(`[copy-vad-assets] Missing ${src}`);
  }
}

if (fs.existsSync(ORT_DIST)) {
  for (const file of fs.readdirSync(ORT_DIST)) {
    if (/^ort-wasm.*\.(wasm|mjs)$/i.test(file)) {
      fs.copyFileSync(path.join(ORT_DIST, file), path.join(TARGET_DIR, file));
      copied += 1;
    }
  }
} else {
  console.warn(`[copy-vad-assets] Missing ${ORT_DIST}`);
}

console.log(`[copy-vad-assets] Copied ${copied} VAD/ORT assets into client/public/vad/`);
