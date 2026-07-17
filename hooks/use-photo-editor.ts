'use client';

import { useEffect, useRef, useState } from 'react';
import {
  applyPresetSettings,
  clampAdjustment,
  clampColorGradingGlobal,
  clampColorWheel,
  clampCurvesSettings,
  clampEffect,
  clampHslChannel,
  clampSettings,
  createDefaultSettings,
  extractPresetSettings,
  type AdjustmentKey,
  type ColorGradingGlobalKey,
  type ColorWheelRegion,
  type CurveChannel,
  type CurvePoint,
  type EffectSliderKey,
  type HslBand,
  type HslChannel,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';
import { createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from '@/lib/photo-editor/history';
import { BUILT_IN_PRESETS, findBuiltInPreset } from '@/lib/photo-editor/presets';
import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';
import { renderPreview, exportEditedBlob } from '@/lib/photo-editor/export';
import { isWebGL2Supported } from '@/lib/photo-editor/gl/webgl-utils';
import { defaultEditFilename, ensureExtension, mimeTypeForExtension } from '@/lib/photo-editor/filename';
import { getR2UploadUrlAction } from '@/actions/r2';
import { sendPhotoAction } from '@/actions/photos';
import {
  listPhotoPresetsAction,
  createPhotoPresetAction,
  updatePhotoPresetAction,
  deletePhotoPresetAction,
  type CustomPreset,
} from '@/actions/photo-presets';

const PREVIEW_MAX_LONG_EDGE = 1500;
const EXPORT_MIME = 'image/jpeg';
const EXPORT_QUALITY = 0.92;

export type EditorMode = 'adjust' | 'effects' | 'presets';

export interface UsePhotoEditorArgs {
  readonly photoId: string;
  readonly galleryId?: string;
  readonly originalFilename?: string;
  readonly onSaved?: () => void;
}

export function usePhotoEditor({ photoId, galleryId, originalFilename, onSaved }: UsePhotoEditorArgs) {
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryState<PhotoEditSettings>>(() => createHistory(createDefaultSettings()));
  const [mode, setMode] = useState<EditorMode>('adjust');
  const [beforeAfter, setBeforeAfter] = useState(false);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRendererRef = useRef<PhotoEditorRenderer | null>(null);
  const sourceSizeRef = useRef({ width: 0, height: 0 });
  const renderFrameRef = useRef(0);

  const settings = history.present;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isWebGL2Supported()) {
        setErrorMessage('This browser does not support WebGL2, which is required for photo editing.');
        setLoadState('error');
        return;
      }

      const response = await fetch(`/api/admin/photos/${photoId}/source`, { cache: 'no-store' });
      if (!response.ok) {
        if (cancelled) return;
        setErrorMessage('Failed to load photo source');
        setLoadState('error');
        return;
      }

      await response
        .blob()
        .then(async (blob) => {
          const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
          if (cancelled) {
            bitmap.close();
            return;
          }

          sourceSizeRef.current = { width: bitmap.width, height: bitmap.height };

          if (previewCanvasRef.current) {
            const renderer = new PhotoEditorRenderer(previewCanvasRef.current);
            renderer.loadImage(bitmap, bitmap.width, bitmap.height);
            previewRendererRef.current = renderer;
          }

          bitmap.close();
          setHistory(createHistory(createDefaultSettings()));
          setLoadState('ready');
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setErrorMessage(error instanceof Error ? error.message : 'Failed to load photo');
          setLoadState('error');
        });
    }

    void load();

    return () => {
      cancelled = true;
      previewRendererRef.current?.destroy();
      previewRendererRef.current = null;
    };
  }, [photoId]);

  useEffect(() => {
    listPhotoPresetsAction()
      .then(setCustomPresets)
      .catch(() => setCustomPresets([]));
  }, []);

  const previewSettings = !beforeAfter
    ? settings
    : clampSettings({
        ...createDefaultSettings(settings.effects.grainSeed),
        crop: settings.crop,
      });

  useEffect(() => {
    if (loadState !== 'ready') return;
    const renderer = previewRendererRef.current;
    if (!renderer) return;

    cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = requestAnimationFrame(() => {
      renderPreview(renderer, sourceSizeRef.current.width, sourceSizeRef.current.height, previewSettings, PREVIEW_MAX_LONG_EDGE);
    });

    return () => cancelAnimationFrame(renderFrameRef.current);
  }, [previewSettings, loadState]);

  function commit(next: PhotoEditSettings) {
    setHistory((current) => pushHistory(current, clampSettings(next)));
  }

  function updateDraft(next: PhotoEditSettings) {
    setHistory((current) => ({ ...current, present: clampSettings(next) }));
  }

  function setAdjustment(key: AdjustmentKey, value: number, options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      adjustments: { ...settings.adjustments, [key]: clampAdjustment(key, value) },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setEffect(key: EffectSliderKey, value: number, options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      effects: { ...settings.effects, [key]: clampEffect(key, value) },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setColorWheel(
    region: ColorWheelRegion,
    hue: number,
    saturation: number,
    options?: { commit?: boolean }
  ) {
    const next: PhotoEditSettings = {
      ...settings,
      colorGrading: {
        ...settings.colorGrading,
        [region]: {
          ...settings.colorGrading[region],
          hue: clampColorWheel('hue', hue),
          saturation: clampColorWheel('saturation', saturation),
        },
      },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setColorWheelLuminance(region: ColorWheelRegion, value: number, options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      colorGrading: {
        ...settings.colorGrading,
        [region]: {
          ...settings.colorGrading[region],
          luminance: clampColorWheel('luminance', value),
        },
      },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setColorGradingGlobal(key: ColorGradingGlobalKey, value: number, options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      colorGrading: {
        ...settings.colorGrading,
        [key]: clampColorGradingGlobal(key, value),
      },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setHsl(band: HslBand, channel: HslChannel, value: number, options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      hsl: {
        ...settings.hsl,
        [band]: {
          ...settings.hsl[band],
          [channel]: clampHslChannel(channel, value),
        },
      },
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setCurvePoints(channel: CurveChannel, points: readonly CurvePoint[], options?: { commit?: boolean }) {
    const next: PhotoEditSettings = {
      ...settings,
      curves: clampCurvesSettings({
        ...settings.curves,
        [channel]: points,
      }),
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function applyBuiltInPreset(presetId: string) {
    const preset = findBuiltInPreset(presetId);
    if (!preset) return;
    commit(applyPresetSettings(settings, preset.settings));
  }

  function applyCustomPreset(preset: CustomPreset) {
    commit(applyPresetSettings(settings, preset.settings));
  }

  async function saveCurrentAsPreset(name: string) {
    const created = await createPhotoPresetAction(name, extractPresetSettings(settings));
    setCustomPresets((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    return created;
  }

  async function renamePreset(id: string, name: string) {
    const updated = await updatePhotoPresetAction(id, { name });
    setCustomPresets((prev) => prev.map((p) => (p.id === id ? updated : p)));
    return updated;
  }

  async function overwritePreset(id: string) {
    const updated = await updatePhotoPresetAction(id, { settings: extractPresetSettings(settings) });
    setCustomPresets((prev) => prev.map((p) => (p.id === id ? updated : p)));
    return updated;
  }

  async function deletePreset(id: string) {
    await deletePhotoPresetAction(id);
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }

  function undo() {
    setHistory((current) => undoHistory(current));
  }

  function redo() {
    setHistory((current) => redoHistory(current));
  }

  function resetAll() {
    commit(createDefaultSettings(settings.effects.grainSeed));
  }

  const isDirty = history.past.length > 0;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const outputExtension = 'jpg';
  const [saveFilename, setSaveFilename] = useState(() => defaultEditFilename(originalFilename, outputExtension));

  async function save(filename: string) {
    const renderer = previewRendererRef.current;
    if (!renderer || !galleryId) throw new Error('Editor is not ready');

    setIsSaving(true);
    await exportEditedBlob(
      renderer,
      sourceSizeRef.current.width,
      sourceSizeRef.current.height,
      settings,
      EXPORT_MIME,
      EXPORT_QUALITY
    )
      .then(async (blob) => {
        const finalName = ensureExtension(filename, outputExtension);
        const mimeType = mimeTypeForExtension(outputExtension) ?? EXPORT_MIME;
        const file = new File([blob], finalName, { type: mimeType });

        const { uploadUrl, key } = await getR2UploadUrlAction(file.name, file.type);
        const uploadResponse = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!uploadResponse.ok) {
          throw new Error('Failed to upload edited photo');
        }

        await sendPhotoAction({ r2Key: key, galleryId, filename: finalName });
        onSaved?.();
      })
      .finally(() => {
        setIsSaving(false);
      });
  }

  return {
    loadState,
    errorMessage,
    mode,
    setMode,
    settings,
    beforeAfter,
    setBeforeAfter,
    previewCanvasRef,
    setAdjustment,
    setEffect,
    setColorWheel,
    setColorWheelLuminance,
    setColorGradingGlobal,
    setHsl,
    setCurvePoints,
    builtInPresets: BUILT_IN_PRESETS,
    customPresets,
    applyBuiltInPreset,
    applyCustomPreset,
    saveCurrentAsPreset,
    renamePreset,
    overwritePreset,
    deletePreset,
    undo,
    redo,
    canUndo,
    canRedo,
    resetAll,
    isDirty,
    isSaving,
    save,
    saveFilename,
    setSaveFilename,
    outputExtension,
  };
}
