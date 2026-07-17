import type { PhotoEditSettings } from './types';
import { PhotoEditorRenderer } from './gl/renderer';
import { computeCanonicalFrameSize, computeCropPixelSize, computeRenderOutputSize } from './gl/output-size';

const BLUR_OVERLAP_PX = 24;

export function renderPreview(
  renderer: PhotoEditorRenderer,
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  maxLongEdge: number
): { width: number; height: number } {
  const outputSize = computeRenderOutputSize(sourceWidth, sourceHeight, settings, maxLongEdge);
  renderer.render(settings, outputSize);
  return outputSize;
}

export function renderCanonicalFrame(
  renderer: PhotoEditorRenderer,
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  maxLongEdge: number
): { width: number; height: number } {
  const outputSize = computeCanonicalFrameSize(sourceWidth, sourceHeight, settings.crop.rotation, settings.crop.straighten, maxLongEdge);
  const fullFrameSettings: PhotoEditSettings = {
    ...settings,
    crop: { ...settings.crop, x: 0, y: 0, width: 1, height: 1 },
  };
  renderer.render(fullFrameSettings, outputSize);
  return outputSize;
}

function needsBlurOverlap(settings: PhotoEditSettings): boolean {
  return (
    settings.adjustments.texture !== 0 ||
    settings.adjustments.clarity !== 0 ||
    settings.effects.ortonAmount > 0
  );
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

async function exportTiled(
  renderer: PhotoEditorRenderer,
  settings: PhotoEditSettings,
  fullWidth: number,
  fullHeight: number,
  maxSafe: number,
  mimeType: string,
  quality: number
): Promise<Blob> {
  const overlap = needsBlurOverlap(settings) ? BLUR_OVERLAP_PX : 0;
  const tileInner = Math.max(256, maxSafe - overlap * 2);
  if (tileInner + overlap * 2 > maxSafe) {
    throw new Error(
      `This device cannot export this photo at full resolution (GPU limit ${maxSafe}px). Try a tighter crop or a stronger GPU.`
    );
  }

  const composite = document.createElement('canvas');
  composite.width = fullWidth;
  composite.height = fullHeight;
  const ctx = composite.getContext('2d');
  if (!ctx) throw new Error('Could not create export canvas');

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

      const tileSettings = tileSettingsForRegion(settings, fullWidth, fullHeight, regionX, regionY, regionWidth, regionHeight);
      renderer.render(
        tileSettings,
        { width: regionWidth, height: regionHeight },
        {
          fullWidth,
          fullHeight,
          originX: regionX,
          originY: regionY,
        }
      );

      ctx.drawImage(
        renderer.canvas,
        padLeft,
        padTop,
        innerWidth,
        innerHeight,
        x,
        y,
        innerWidth,
        innerHeight
      );
    }
  }

  return canvasToBlob(composite, mimeType, quality);
}

export async function exportEditedBlob(
  renderer: PhotoEditorRenderer,
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  mimeType: string,
  quality: number
): Promise<Blob> {
  const maxSafe = renderer.getMaxSafeDimension();
  const fullSize = computeCropPixelSize(sourceWidth, sourceHeight, settings);
  const fullWidth = Math.max(2, Math.round(fullSize.width));
  const fullHeight = Math.max(2, Math.round(fullSize.height));

  if (Math.max(fullWidth, fullHeight) <= maxSafe) {
    renderer.render(settings, { width: fullWidth, height: fullHeight });
    return canvasToBlob(renderer.canvas, mimeType, quality);
  }

  try {
    return await exportTiled(renderer, settings, fullWidth, fullHeight, maxSafe, mimeType, quality);
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error(
      `This device cannot export this photo at full resolution (GPU limit ${maxSafe}px). Try a tighter crop or a stronger GPU.`
    );
  }
}
