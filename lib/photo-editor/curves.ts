import {
  clampCurvePoints,
  clampCurvesSettings,
  defaultCurvesSettings,
  type CurveChannel,
  type CurvePoint,
  type CurvesSettings,
} from './types';

const LUT_SIZE = 256;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function monotoneTangents(xs: readonly number[], ys: readonly number[]): number[] {
  const n = xs.length;
  const deltas: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1]! - xs[i]!;
    deltas.push(dx > 1e-8 ? (ys[i + 1]! - ys[i]!) / dx : 0);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = deltas[0] ?? 0;
  tangents[n - 1] = deltas[n - 2] ?? 0;

  for (let i = 1; i < n - 1; i++) {
    if (deltas[i - 1]! * deltas[i]! <= 0) tangents[i] = 0;
    else tangents[i] = (deltas[i - 1]! + deltas[i]!) * 0.5;
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(deltas[i]!) < 1e-8) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = tangents[i]! / deltas[i]!;
    const b = tangents[i + 1]! / deltas[i]!;
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      tangents[i] = t * a * deltas[i]!;
      tangents[i + 1] = t * b * deltas[i]!;
    }
  }

  return tangents;
}

export function evaluateCurve(points: readonly CurvePoint[], input: number): number {
  const clamped = clampCurvePoints(points);
  const x = clamp01(input);
  if (clamped.length === 2 && clamped[0]!.y === 0 && clamped[1]!.y === 1) return x;

  const xs = clamped.map((p) => p.x);
  const ys = clamped.map((p) => p.y);
  const tangents = monotoneTangents(xs, ys);

  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]!) i++;

  const x0 = xs[i]!;
  const x1 = xs[i + 1]!;
  const y0 = ys[i]!;
  const y1 = ys[i + 1]!;
  const dx = x1 - x0;
  if (dx < 1e-8) return clamp01(y1);

  const t = (x - x0) / dx;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return clamp01(h00 * y0 + h10 * dx * tangents[i]! + h01 * y1 + h11 * dx * tangents[i + 1]!);
}

export function sampleCurvePath(points: readonly CurvePoint[], samples = 64): readonly CurvePoint[] {
  const result: CurvePoint[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = i / samples;
    result.push({ x, y: evaluateCurve(points, x) });
  }
  return result;
}

export function bakeCurvesLut(curves: CurvesSettings): Uint8Array {
  const data = new Uint8Array(LUT_SIZE * 4);
  const clamped = clampCurvesSettings(curves);
  for (let i = 0; i < LUT_SIZE; i++) {
    const x = i / (LUT_SIZE - 1);
    const offset = i * 4;
    data[offset] = Math.round(evaluateCurve(clamped.r, x) * 255);
    data[offset + 1] = Math.round(evaluateCurve(clamped.g, x) * 255);
    data[offset + 2] = Math.round(evaluateCurve(clamped.b, x) * 255);
    data[offset + 3] = Math.round(evaluateCurve(clamped.rgb, x) * 255);
  }
  return data;
}

export function isIdentityCurve(points: readonly CurvePoint[]): boolean {
  const clamped = clampCurvePoints(points);
  return clamped.length === 2 && clamped[0]!.y === 0 && clamped[1]!.y === 1;
}

export function isIdentityCurves(curves: CurvesSettings): boolean {
  return (
    isIdentityCurve(curves.rgb) &&
    isIdentityCurve(curves.r) &&
    isIdentityCurve(curves.g) &&
    isIdentityCurve(curves.b)
  );
}

export const CURVE_CHANNELS: readonly CurveChannel[] = ['rgb', 'r', 'g', 'b'];

export const CURVE_CHANNEL_LABELS: Record<CurveChannel, string> = {
  rgb: 'RGB',
  r: 'Red',
  g: 'Green',
  b: 'Blue',
};

export { defaultCurvesSettings, clampCurvesSettings, clampCurvePoints };
