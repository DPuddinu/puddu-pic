import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';
import { exportEditedBlob } from '@/lib/photo-editor/export';
import {
  base64ToUint8,
  createDefaultSettings,
  createEmptyMask,
  createRadialComponent,
  defaultLocalAdjustSettings,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';
import { upsertMaskComponent } from '@/lib/photo-editor/mask-compose';
import { maskHasLocalEffect } from '@/lib/photo-editor/mask-merge';

export interface VerifyRequest {
  readonly width: number;
  readonly height: number;
  readonly useClarity: boolean;
  readonly useRadialMask: boolean;
}

export interface VerifyResult {
  readonly requested: [number, number];
  readonly exported: [number, number];
  readonly maxTileDimension: number;
  readonly drawingBuffer: [number, number];
  /** Sampled as [r, g] at the four corners of the exported image. */
  readonly corners: Record<'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight', [number, number]>;
  /** Largest jump between horizontally adjacent pixels along the middle row. */
  readonly maxRowStep: number;
  /** Mean luma of a band, sampled at 32 points across the middle row. */
  readonly rowLuma: number[];
  /**
   * Number of separate horizontal runs where the mask lifted blue, scanning the
   * row through the mask centre. Must be 1; more would mean the mask repeated
   * once per tile.
   */
  readonly brightRuns: number;
  readonly diagnostics: {
    readonly maskAlphaMax: number;
    readonly maskAlphaNonZero: number;
    readonly maskHasEffect: boolean;
    readonly blueAtMaskCentre: number;
    readonly blueBaseline: number;
  };
}

declare global {
  interface Window {
    __verifyReady?: boolean;
    __verify?: (request: VerifyRequest) => Promise<VerifyResult>;
  }
}

/** Smooth ramp: red tracks x, green tracks y. Any crop shows up as a corner that never reaches 255. */
function buildRampBitmap(width: number, height: number): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context for ramp');

  const horizontal = ctx.createLinearGradient(0, 0, width, 0);
  horizontal.addColorStop(0, 'rgb(0,0,128)');
  horizontal.addColorStop(1, 'rgb(255,0,128)');
  ctx.fillStyle = horizontal;
  ctx.fillRect(0, 0, width, height);

  const vertical = ctx.createLinearGradient(0, 0, 0, height);
  vertical.addColorStop(0, 'rgba(0,0,0,0)');
  vertical.addColorStop(1, 'rgba(0,255,0,1)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  return createImageBitmap(canvas);
}

function buildSettings(request: VerifyRequest, width: number, height: number): PhotoEditSettings {
  let settings = createDefaultSettings(1);
  if (request.useClarity) {
    settings = { ...settings, adjustments: { ...settings.adjustments, clarity: 40 } };
  }
  if (request.useRadialMask) {
    // A small radial at 25% / 40%, mimicking a local eye adjustment.
    const maskWidth = Math.min(1024, width);
    const maskHeight = Math.max(1, Math.round((maskWidth / width) * height));
    let mask = createEmptyMask('mask_verify', 'Verify', maskWidth, maskHeight);
    // Radial geometry is in mask-bitmap pixels, and cy is measured from the top.
    mask = upsertMaskComponent(
      mask,
      createRadialComponent('comp_verify', 'Radial', 'add', {
        cx: 0.25 * maskWidth,
        cy: 0.4 * maskHeight,
        radius: 0.08 * maskWidth,
        feather: 30,
      })
    );
    mask = {
      ...mask,
      settings: {
        ...defaultLocalAdjustSettings(),
        adjustments: { ...defaultLocalAdjustSettings().adjustments, exposure: 2 },
      },
    };
    settings = { ...settings, masks: [mask] };
  }
  return settings;
}

async function verify(request: VerifyRequest): Promise<VerifyResult> {
  const { width, height } = request;
  const canvas = document.querySelector('#canvas');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('canvas missing');

  const bitmap = await buildRampBitmap(width, height);
  const renderer = new PhotoEditorRenderer(canvas);
  try {
    renderer.loadImage(bitmap, width, height);
    const settings = buildSettings(request, width, height);
    const blob = await exportEditedBlob(renderer, width, height, settings, 'image/png', 1);

    const out = await createImageBitmap(blob);
    const probe = document.createElement('canvas');
    probe.width = out.width;
    probe.height = out.height;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no probe context');
    ctx.drawImage(out, 0, 0);

    const at = (x: number, y: number): [number, number] => {
      const d = ctx.getImageData(x, y, 1, 1).data;
      return [d[0]!, d[1]!];
    };
    const corners = {
      topLeft: at(0, 0),
      topRight: at(out.width - 1, 0),
      bottomLeft: at(0, out.height - 1),
      bottomRight: at(out.width - 1, out.height - 1),
    };

    const midY = Math.floor(out.height / 2);
    const row = ctx.getImageData(0, midY, out.width, 1).data;
    let maxRowStep = 0;
    for (let x = 1; x < out.width; x++) {
      const step = Math.abs(row[x * 4]! - row[(x - 1) * 4]!);
      if (step > maxRowStep) maxRowStep = step;
    }
    const rowLuma: number[] = [];
    for (let i = 0; i < 32; i++) {
      const x = Math.min(out.width - 1, Math.round((i / 31) * (out.width - 1)));
      rowLuma.push(row[x * 4]!);
    }

    // The ramp keeps blue flat at 128, so any lift along this row is the mask's doing.
    const maskRow = ctx.getImageData(0, Math.round(0.4 * out.height), out.width, 1).data;
    let brightRuns = 0;
    let inRun = false;
    for (let x = 0; x < out.width; x++) {
      const bright = maskRow[x * 4 + 2]! > 160;
      if (bright && !inRun) brightRuns++;
      inRun = bright;
    }

    const mask = settings.masks[0];
    const alpha = mask ? base64ToUint8(mask.alphaBase64) : new Uint8Array(0);
    let maskAlphaMax = 0;
    let maskAlphaNonZero = 0;
    for (const value of alpha) {
      if (value > maskAlphaMax) maskAlphaMax = value;
      if (value > 0) maskAlphaNonZero++;
    }
    const centreBlue = ctx.getImageData(
      Math.round(0.25 * out.width),
      Math.round(0.4 * out.height),
      1,
      1
    ).data[2]!;
    const baselineBlue = ctx.getImageData(Math.round(0.75 * out.width), Math.round(0.4 * out.height), 1, 1).data[2]!;

    const exported: [number, number] = [out.width, out.height];
    out.close();
    return {
      diagnostics: {
        maskAlphaMax,
        maskAlphaNonZero,
        maskHasEffect: mask ? maskHasLocalEffect(mask) : false,
        blueAtMaskCentre: centreBlue,
        blueBaseline: baselineBlue,
      },
      requested: [width, height],
      exported,
      maxTileDimension: renderer.getMaxTileDimension(),
      drawingBuffer: [renderer.getDrawingBufferSize().width, renderer.getDrawingBufferSize().height],
      corners,
      maxRowStep,
      rowLuma,
      brightRuns,
    };
  } finally {
    renderer.destroy();
    bitmap.close();
  }
}

window.__verify = verify;
window.__verifyReady = true;
