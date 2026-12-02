// Zero-dependency PNG icon generator for Paraline (parallel bilingual bars badge)
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = resolve(import.meta.dirname, '..', 'public', 'icons');
mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function roundedRectDist(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const nx = (x + 0.5) / s;
      const ny = (y + 0.5) / s;

      // Outer rounded square badge
      const bgDist = roundedRectDist(nx, ny, 0.5, 0.5, 0.46, 0.46, 0.22);
      const aa = 1 / s;
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - bgDist / aa));
      if (bgAlpha <= 0) continue;

      // Diagonal indigo (#4f46e5) -> cyan (#06b6d4) gradient
      const t = Math.max(0, Math.min(1, nx * 0.65 + ny * 0.55));
      let r = 79 + (6 - 79) * t;
      let g = 70 + (182 - 70) * t;
      let b = 229 + (212 - 229) * t;

      // Top bar (white, primary line)
      const topBar = roundedRectDist(nx, ny, 0.46, 0.37, 0.25, 0.075, 0.06);
      // Bottom bar (soft cyan-white, translated parallel line, slightly shifted right)
      const botBar = roundedRectDist(nx, ny, 0.54, 0.63, 0.25, 0.075, 0.06);

      const topAlpha = Math.max(0, Math.min(1, 0.5 - topBar / aa));
      const botAlpha = Math.max(0, Math.min(1, 0.5 - botBar / aa));

      if (topAlpha > 0) {
        r = r * (1 - topAlpha) + 255 * topAlpha;
        g = g * (1 - topAlpha) + 255 * topAlpha;
        b = b * (1 - topAlpha) + 255 * topAlpha;
      }
      if (botAlpha > 0) {
        const ba = botAlpha * 0.88;
        r = r * (1 - ba) + 207 * ba;
        g = g * (1 - ba) + 250 * ba;
        b = b * (1 - ba) + 254 * ba;
      }

      const idx = (y * s + x) * 4;
      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = Math.round(bgAlpha * 255);
    }
  }
  return encodePng(size, buf);
}

for (const size of SIZES) {
  writeFileSync(resolve(OUT_DIR, `icon${size}.png`), renderIcon(size));
}
console.log(`Generated Paraline icons (${SIZES.join(', ')}) in public/icons/`);
