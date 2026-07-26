import sharp from 'sharp';

export interface PixelDiffResult {
  readonly width: number;
  readonly height: number;
  readonly maxAbs: number;
  readonly meanAbs: number;
  readonly mismatchedPixels: number;
}

export const PIXEL_MAX_ABS = 2;
export const PIXEL_MEAN_ABS = 0.5;

export async function diffPngBuffers(actual: Buffer, expected: Buffer): Promise<PixelDiffResult> {
  const [aMeta, eMeta] = await Promise.all([sharp(actual).metadata(), sharp(expected).metadata()]);
  if (aMeta.width !== eMeta.width || aMeta.height !== eMeta.height) {
    throw new Error(
      `Dimension mismatch: actual ${aMeta.width}x${aMeta.height} vs expected ${eMeta.width}x${eMeta.height}`
    );
  }

  const width = aMeta.width ?? 0;
  const height = aMeta.height ?? 0;
  const [aRaw, eRaw] = await Promise.all([
    sharp(actual).ensureAlpha().raw().toBuffer(),
    sharp(expected).ensureAlpha().raw().toBuffer(),
  ]);

  let maxAbs = 0;
  let sumAbs = 0;
  let mismatchedPixels = 0;
  const pixelCount = width * height;

  for (let i = 0; i < aRaw.length; i++) {
    const d = Math.abs(aRaw[i]! - eRaw[i]!);
    if (d > maxAbs) maxAbs = d;
    sumAbs += d;
    if (d > PIXEL_MAX_ABS && i % 4 !== 3) {
      mismatchedPixels += 1;
    }
  }

  return {
    width,
    height,
    maxAbs,
    meanAbs: sumAbs / Math.max(1, aRaw.length),
    mismatchedPixels: Math.ceil(mismatchedPixels / 3),
  };
}

export function passesPixelDiff(result: PixelDiffResult): boolean {
  return result.maxAbs <= PIXEL_MAX_ABS && result.meanAbs <= PIXEL_MEAN_ABS;
}
