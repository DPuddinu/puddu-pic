import { clamp01 } from '@/lib/math';
import { linearFeatherOffsetPx } from '@/lib/photo-editor/mask-paint-guides';

export function linearFeatherPx(feather: number, width: number, height: number): number {
  return linearFeatherOffsetPx(feather, width, height);
}

function effectiveMaskCoverage(alpha: number, invert: boolean): number {
  const coverage = clamp01(alpha / 255);
  return invert ? 1 - coverage : coverage;
}

export function fillLinearMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  originX: number,
  originY: number,
  dirX: number,
  dirY: number,
  feather: number
) {
  let nx = dirX;
  let ny = dirY;
  let len = Math.hypot(nx, ny);
  if (len < 1e-6) {
    nx = 0;
    ny = 1;
    len = 1;
  } else {
    nx /= len;
    ny /= len;
  }

  const featherPx = linearFeatherPx(feather, width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = (x + 0.5 - originX) * nx + (y + 0.5 - originY) * ny;
      let coverage = 0;
      if (t <= 0) {
        coverage = 1;
      } else if (featherPx <= 1e-6) {
        coverage = 0;
      } else if (t >= featherPx) {
        coverage = 0;
      } else {
        coverage = 1 - t / featherPx;
      }
      alpha[y * width + x] = Math.round(255 * coverage);
    }
  }
}

export function fillRadialMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  feather: number
) {
  const outer = Math.max(0.5, radius);
  const hardness = 1 - clamp01(feather / 100);
  const softStart = outer * hardness;
  const outer2 = outer * outer;
  const inner2 = softStart * softStart;
  const border2 = Math.max(1e-6, outer2 - inner2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist2 = dx * dx + dy * dy;
      let coverage = 1;
      if (dist2 >= outer2) {
        coverage = 0;
      } else if (dist2 > inner2) {
        const ratio = clamp01((outer2 - dist2) / border2);
        coverage = ratio * ratio;
      }
      alpha[y * width + x] = Math.round(255 * coverage);
    }
  }
}
