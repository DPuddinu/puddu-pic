import type { PhotoEditSettings } from './types';
import { PhotoEditorRenderer, type MaskOverlayOptions } from './gl/renderer';
import { computeCropPixelSize, computeRenderOutputSize } from './gl/output-size';

/** `BLUR_FRAGMENT_SOURCE` samples a fixed ±16 texel window per pass. */
const BLUR_TAP_RADIUS_PX = 16;

export function renderPreview(
  renderer: PhotoEditorRenderer,
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  maxLongEdge: number,
  overlay?: MaskOverlayOptions | null
): { width: number; height: number } {
  const outputSize = computeRenderOutputSize(sourceWidth, sourceHeight, settings, maxLongEdge);
  renderer.render(settings, outputSize, undefined, overlay);
  return outputSize;
}

/**
 * Blur stages chain, so each one widens the neighbourhood a tile needs in order
 * to match a seamless full-frame render.
 */
function blurOverlapPx(settings: PhotoEditSettings): number {
  const activeMasks = settings.masks.filter((mask) => mask.amount > 0);
  const usesTexture =
    settings.adjustments.texture !== 0 ||
    activeMasks.some((mask) => mask.settings.adjustments.texture !== 0);
  const usesClarity =
    settings.adjustments.clarity !== 0 ||
    activeMasks.some((mask) => mask.settings.adjustments.clarity !== 0);
  const usesOrton =
    settings.effects.ortonAmount > 0 || activeMasks.some((mask) => mask.settings.ortonAmount > 0);

  const stages = Number(usesTexture) + Number(usesClarity) + Number(usesOrton);
  return stages * BLUR_TAP_RADIUS_PX;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to export edited photo'));
        return;
      }
      resolve(blob);
    }, mimeType, quality);
  });
}

/**
 * Narrows the crop to one tile. `x`/`y` are GL-space (origin bottom-left), which
 * is the space `crop` and the mask UVs live in.
 */
function tileSettingsForRegion(
  settings: PhotoEditSettings,
  fullWidth: number,
  fullHeight: number,
  x: number,
  y: number,
  width: number,
  height: number
): PhotoEditSettings {
  return {
    ...settings,
    crop: {
      ...settings.crop,
      x: settings.crop.x + (x / fullWidth) * settings.crop.width,
      y: settings.crop.y + (y / fullHeight) * settings.crop.height,
      width: (width / fullWidth) * settings.crop.width,
      height: (height / fullHeight) * settings.crop.height,
    },
  };
}

export async function exportEditedBlob(
  renderer: PhotoEditorRenderer,
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  mimeType: string,
  quality: number
): Promise<Blob> {
  const fullSize = computeCropPixelSize(sourceWidth, sourceHeight, settings);
  const fullWidth = Math.max(2, Math.round(fullSize.width));
  const fullHeight = Math.max(2, Math.round(fullSize.height));

  const composite = document.createElement('canvas');
  composite.width = fullWidth;
  composite.height = fullHeight;
  const ctx = composite.getContext('2d');
  if (!ctx) throw new Error('Could not create export canvas');
  if (composite.width !== fullWidth || composite.height !== fullHeight) {
    throw new Error(`This device cannot export an image of ${fullWidth}×${fullHeight}px. Try a tighter crop.`);
  }

  const overlap = blurOverlapPx(settings);
  const maxTile = renderer.getMaxTileDimension();
  const tileInner = Math.max(64, maxTile - overlap * 2);

  for (let y = 0; y < fullHeight; y += tileInner) {
    for (let x = 0; x < fullWidth; x += tileInner) {
      const innerWidth = Math.min(tileInner, fullWidth - x);
      const innerHeight = Math.min(tileInner, fullHeight - y);
      const padLeft = Math.min(overlap, x);
      const padTop = Math.min(overlap, y);
      const padRight = Math.min(overlap, fullWidth - (x + innerWidth));
      const padBottom = Math.min(overlap, fullHeight - (y + innerHeight));

      const regionX = x - padLeft;
      const regionY = y - padTop;
      const regionWidth = innerWidth + padLeft + padRight;
      const regionHeight = innerHeight + padTop + padBottom;
      // The loop walks top-down canvas rows; crop and mask UVs are bottom-up.
      const regionYFromBottom = fullHeight - (regionY + regionHeight);

      const tileSettings = tileSettingsForRegion(
        settings,
        fullWidth,
        fullHeight,
        regionX,
        regionYFromBottom,
        regionWidth,
        regionHeight
      );
      const pixels = renderer.renderToPixels(
        tileSettings,
        { width: regionWidth, height: regionHeight },
        { fullWidth, fullHeight, originX: regionX, originY: regionYFromBottom }
      );

      ctx.putImageData(
        new ImageData(pixels, regionWidth, regionHeight),
        regionX,
        regionY,
        padLeft,
        padTop,
        innerWidth,
        innerHeight
      );
    }
  }

  return canvasToBlob(composite, mimeType, quality);
}
