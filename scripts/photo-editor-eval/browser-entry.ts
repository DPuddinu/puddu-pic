import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';
import { exportEditedBlob } from '@/lib/photo-editor/export';
import { parsePhotoEditSettings, type PhotoEditSettings } from '@/lib/photo-editor/types';
import { computeCropPixelSize } from '@/lib/photo-editor/gl/output-size';

export interface EvalExportRequest {
  readonly imageBytes: ArrayBuffer;
  readonly settingsJson: string;
}

export interface EvalExportResult {
  readonly pngBytes: ArrayBuffer;
  readonly width: number;
  readonly height: number;
}

declare global {
  interface Window {
    __photoEditorEvalReady?: boolean;
    __photoEditorEvalExport?: (request: EvalExportRequest) => Promise<EvalExportResult>;
  }
}

async function exportCase(request: EvalExportRequest): Promise<EvalExportResult> {
  const settings = parsePhotoEditSettings(request.settingsJson);
  if (!settings) {
    throw new Error('Invalid settings JSON');
  }

  const blob = new Blob([request.imageBytes], { type: 'image/jpeg' });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.querySelector('#canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Canvas missing');
  }

  const renderer = new PhotoEditorRenderer(canvas);
  try {
    renderer.loadImage(bitmap, bitmap.width, bitmap.height);
    const size = computeCropPixelSize(bitmap.width, bitmap.height, settings as PhotoEditSettings);
    const width = Math.max(2, Math.round(size.width));
    const height = Math.max(2, Math.round(size.height));
    const outBlob = await exportEditedBlob(
      renderer,
      bitmap.width,
      bitmap.height,
      settings,
      'image/png',
      1
    );
    const pngBytes = await outBlob.arrayBuffer();
    return { pngBytes, width, height };
  } finally {
    renderer.destroy();
    bitmap.close();
  }
}

window.__photoEditorEvalExport = exportCase;
window.__photoEditorEvalReady = true;
