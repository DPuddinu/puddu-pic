import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';

export type PreviewSourceBackup =
  | { readonly kind: 'float'; readonly data: Float32Array; readonly width: number; readonly height: number }
  | { readonly kind: 'raster'; readonly bitmap: ImageBitmap };

export function applyPreviewSourceToRenderer(
  renderer: PhotoEditorRenderer,
  backup: PreviewSourceBackup
): { width: number; height: number } {
  if (backup.kind === 'float') {
    renderer.loadFloatImage(backup.data, backup.width, backup.height);
    return { width: backup.width, height: backup.height };
  }
  renderer.loadImage(backup.bitmap, backup.bitmap.width, backup.bitmap.height);
  return { width: backup.bitmap.width, height: backup.bitmap.height };
}

export function recoverPreviewRenderer(args: {
  readonly canvas: HTMLCanvasElement;
  readonly backup: PreviewSourceBackup;
  readonly existing: PhotoEditorRenderer | null;
  /** Rebuild even when the context still reports as valid (soft GPU wipe). */
  readonly force?: boolean;
}): PhotoEditorRenderer | null {
  const { canvas, backup, existing, force = false } = args;
  if (!force && existing && !existing.isContextLost()) return existing;

  existing?.destroy();

  const width = canvas.width;
  const height = canvas.height;
  if (width > 0 && height > 0) {
    canvas.width = width;
    canvas.height = height;
  }

  let renderer: PhotoEditorRenderer;
  try {
    renderer = new PhotoEditorRenderer(canvas);
  } catch {
    return null;
  }

  if (renderer.isContextLost()) {
    renderer.destroy();
    return null;
  }

  applyPreviewSourceToRenderer(renderer, backup);
  return renderer;
}

/**
 * After the app returns from background, always rebuild the renderer.
 * Mobile PWAs often wipe GPU resources without flipping `isContextLost()`.
 */
export function restorePreviewAfterResume(args: {
  readonly canvas: HTMLCanvasElement;
  readonly backup: PreviewSourceBackup;
  readonly existing: PhotoEditorRenderer | null;
}): PhotoEditorRenderer | null {
  return recoverPreviewRenderer({
    canvas: args.canvas,
    backup: args.backup,
    existing: args.existing,
    force: true,
  });
}
