export function resampleAlpha(
  source: Uint8Array,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number
): Uint8Array {
  const tw = Math.max(1, targetWidth);
  const th = Math.max(1, targetHeight);
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const out = new Uint8Array(tw * th);

  if (sw === tw && sh === th && source.length >= tw * th) {
    out.set(source.subarray(0, tw * th));
    return out;
  }

  for (let y = 0; y < th; y++) {
    const sy = Math.min(sh - 1, Math.floor((y / th) * sh));
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(sw - 1, Math.floor((x / tw) * sw));
      out[y * tw + x] = source[sy * sw + sx] ?? 0;
    }
  }
  return out;
}

export function invertAlpha(alpha: Uint8Array): Uint8Array {
  const out = new Uint8Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) {
    out[i] = 255 - (alpha[i] ?? 0);
  }
  return out;
}

export function featherAlpha(alpha: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const r = Math.max(0, Math.min(8, Math.round(radius)));
  if (r <= 0) return alpha;

  const tmp = new Uint8Array(alpha.length);
  const out = new Uint8Array(alpha.length);
  const w = Math.max(1, width);
  const h = Math.max(1, height);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        sum += alpha[y * w + xx] ?? 0;
        count++;
      }
      tmp[y * w + x] = count > 0 ? Math.round(sum / count) : 0;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        sum += tmp[yy * w + x] ?? 0;
        count++;
      }
      out[y * w + x] = count > 0 ? Math.round(sum / count) : 0;
    }
  }

  return out;
}

export function floatMaskToUint8(data: Float32Array | Uint8Array | Uint8ClampedArray): Uint8Array {
  if (data instanceof Float32Array) {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
      out[i] = Math.round(Math.min(1, Math.max(0, data[i] ?? 0)) * 255);
    }
    return out;
  }
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i] ?? 0;
    out[i] = v <= 1 ? Math.round(v * 255) : Math.min(255, v);
  }
  return out;
}
