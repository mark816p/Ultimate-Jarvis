import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ICONS_DIR = path.join(ROOT, 'src-tauri', 'icons');

fs.mkdirSync(ICONS_DIR, { recursive: true });

// Precompute CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function renderArcReactorIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const half = (size - 1) / 2;
  const invR = 1 / (size * 0.48);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 2x2 supersampling for smooth anti-aliased rings
      let ar = 0;
      let ag = 0;
      let ab = 0;
      let aa = 0;

      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const px = x + (sx === 0 ? -0.25 : 0.25) - half;
          const py = y + (sy === 0 ? -0.25 : 0.25) - half;
          const r = Math.sqrt(px * px + py * py) * invR;
          const angle = Math.atan2(py, px);

          // Circular dark badge background (#11161c with subtle vignette)
          const badgeAlpha = 1 - smoothstep(0.96, 1.0, r);
          let red = 17;
          let green = 22;
          let blue = 28;

          if (badgeAlpha > 0) {
            // Subtle radial ambient cyan glow inside dark badge
            const glow = Math.exp(-r * r * 3.2) * 0.45;
            red += glow * 0;
            green += glow * 145;
            blue += glow * 215;

            // Outer structural ring (#00d4ff)
            const outerRing = Math.exp(-Math.pow((r - 0.80) / 0.045, 2));
            // Segmented mid ring (10 arc segments)
            const segWave = Math.cos(angle * 10) > -0.25 ? 1.0 : 0.22;
            const midRing = Math.exp(-Math.pow((r - 0.56) / 0.055, 2)) * segWave;
            // Inner crisp ring
            const innerRing = Math.exp(-Math.pow((r - 0.34) / 0.038, 2));
            // Bright central core
            const core = (1 - smoothstep(0.14, 0.22, r)) * 0.95;

            const cyanIntensity = Math.min(1.2, outerRing * 0.9 + midRing * 0.95 + innerRing * 0.85);
            red = red * (1 - Math.min(1, cyanIntensity)) + 0 * Math.min(1, cyanIntensity);
            green = green * (1 - Math.min(1, cyanIntensity)) + 212 * Math.min(1, cyanIntensity);
            blue = blue * (1 - Math.min(1, cyanIntensity)) + 255 * Math.min(1, cyanIntensity);

            // Core highlights toward crisp ice-white cyan (#ccf6ff)
            red = red * (1 - core) + 210 * core;
            green = green * (1 - core) + 248 * core;
            blue = blue * (1 - core) + 255 * core;
          }

          ar += Math.max(0, Math.min(255, red)) * badgeAlpha;
          ag += Math.max(0, Math.min(255, green)) * badgeAlpha;
          ab += Math.max(0, Math.min(255, blue)) * badgeAlpha;
          aa += badgeAlpha;
        }
      }

      const idx = (y * size + x) * 4;
      if (aa > 0) {
        rgba[idx] = Math.round(ar / aa);
        rgba[idx + 1] = Math.round(ag / aa);
        rgba[idx + 2] = Math.round(ab / aa);
        rgba[idx + 3] = Math.round((aa / 4) * 255);
      }
    }
  }

  return encodePngRgba(size, rgba);
}

function buildIco(entries) {
  // entries: [{ size, pngBuf }]
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = icon
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, pngBuf } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0; // palette colors
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(pngBuf.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += pngBuf.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.pngBuf)]);
}

const png16 = renderArcReactorIcon(16);
const png32 = renderArcReactorIcon(32);
const png48 = renderArcReactorIcon(48);
const png128 = renderArcReactorIcon(128);
const png256 = renderArcReactorIcon(256);

fs.writeFileSync(path.join(ICONS_DIR, '32x32.png'), png32);
fs.writeFileSync(path.join(ICONS_DIR, '128x128.png'), png128);
fs.writeFileSync(path.join(ICONS_DIR, '128x128@2x.png'), png256);
fs.writeFileSync(path.join(ICONS_DIR, 'icon.png'), png256);

const icoBuf = buildIco([
  { size: 16, pngBuf: png16 },
  { size: 32, pngBuf: png32 },
  { size: 48, pngBuf: png48 },
  { size: 128, pngBuf: png128 },
  { size: 256, pngBuf: png256 },
]);
fs.writeFileSync(path.join(ICONS_DIR, 'icon.ico'), icoBuf);

const publicDir = path.join(ROOT, 'client', 'public');
fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'favicon.png'), png128);

const loadingDir = path.join(ROOT, 'src-tauri', 'loading');
fs.mkdirSync(loadingDir, { recursive: true });
fs.writeFileSync(path.join(loadingDir, 'favicon.png'), png128);

console.log('[generate-icons] Wrote multi-res Arc Reactor icons, icon.ico, and favicons:', {
  '32x32.png': png32.length,
  '128x128.png': png128.length,
  '128x128@2x.png': png256.length,
  'icon.png': png256.length,
  'icon.ico': icoBuf.length,
});
