import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SOURCE_PATH } from './cases';

export async function writeColorChartIfNeeded(force = false) {
  if (!force && fs.existsSync(SOURCE_PATH)) return;

  const size = 256;
  const cells = 8;
  const cell = size / cells;
  const buf = Buffer.alloc(size * size * 3);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const i = (y * size + x) * 3;
      const hue = ((cx + cy * cells) / (cells * cells)) * 360;
      const s = 0.85;
      const l = 0.35 + (cy / cells) * 0.4;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const hp = hue / 60;
      const x2 = c * (1 - Math.abs((hp % 2) - 1));
      let r = 0;
      let g = 0;
      let b = 0;
      if (hp < 1) {
        r = c;
        g = x2;
      } else if (hp < 2) {
        r = x2;
        g = c;
      } else if (hp < 3) {
        g = c;
        b = x2;
      } else if (hp < 4) {
        g = x2;
        b = c;
      } else if (hp < 5) {
        r = x2;
        b = c;
      } else {
        r = c;
        b = x2;
      }
      const m = l - c / 2;
      buf[i] = Math.round((r + m) * 255);
      buf[i + 1] = Math.round((g + m) * 255);
      buf[i + 2] = Math.round((b + m) * 255);
    }
  }

  fs.mkdirSync(path.dirname(SOURCE_PATH), { recursive: true });
  await sharp(buf, { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 95 })
    .toFile(SOURCE_PATH);
}
