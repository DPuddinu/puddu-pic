'use client';

import { useEffect, useRef, useState } from 'react';
import {
  applyPresetSettings,
  base64ToUint8,
  clampAdjustment,
  clampColorGradingGlobal,
  clampColorWheel,
  clampCurvesSettings,
  clampEffect,
  clampHslChannel,
  clampSettings,
  createDefaultSettings,
  createEmptyMask,
  extractPresetSettings,
  uint8ToBase64,
  type AdjustmentKey,
  type ColorGradingGlobalKey,
  type ColorWheelRegion,
  type CurveChannel,
  type CurvePoint,
  type EffectSliderKey,
  type HslBand,
  type HslChannel,
  type LocalAdjustSettings,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';
import { createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from '@/lib/photo-editor/history';
import { BUILT_IN_PRESETS, findBuiltInPreset } from '@/lib/photo-editor/presets';
import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';
import { renderPreview, exportEditedBlob } from '@/lib/photo-editor/export';
import { isWebGL2Supported } from '@/lib/photo-editor/gl/webgl-utils';
import { defaultEditFilename, ensureExtension, mimeTypeForExtension } from '@/lib/photo-editor/filename';
import {
  decodeFloatImageCache,
  decodeRasterBitmap,
  decodeRawBytesToFloat,
  encodeFloatImageCache,
  type FloatImage,
} from '@/lib/photo-editor/float-image';
import { isRawFilename } from '@/lib/photo-editor/raw-formats';
import { floatImageToJpegBlob, maskDimensionsForSource, paintBrushStamp } from '@/lib/photo-editor/mask-brush';
import { fillLinearMask, fillRadialMask } from '@/lib/photo-editor/mask-shapes';
import { clearEditorDraft, loadEditorDraft, saveEditorDraft } from '@/lib/photo-editor/draft-storage';
import { getR2UploadUrlAction } from '@/actions/r2';
import { sendPhotoAction } from '@/actions/photos';
import {
  listPhotoPresetsAction,
  createPhotoPresetAction,
  updatePhotoPresetAction,
  deletePhotoPresetAction,
  type CustomPreset,
} from '@/actions/photo-presets';
import { triggerDownload } from '@/lib/download';

const PREVIEW_MIN_LONG_EDGE = 1500;
const EXPORT_MIME = 'image/jpeg';
const EXPORT_QUALITY = 1;
const DRAFT_SAVE_DEBOUNCE_MS = 400;

function previewMaxLongEdge(
  canvas: HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  maxSafe: number
): number {
  const parent = canvas.parentElement;
  const availW = parent?.clientWidth ?? canvas.clientWidth ?? 0;
  const availH = parent?.clientHeight ?? canvas.clientHeight ?? 0;
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 3);
  const sourceLongEdge = Math.max(sourceWidth, sourceHeight, 1);
  const cappedSafe = Math.max(2, Math.min(sourceLongEdge, maxSafe));

  if (availW < 2 || availH < 2) {
    return Math.min(cappedSafe, PREVIEW_MIN_LONG_EDGE);
  }

  const fitScale = Math.min(availW / Math.max(sourceWidth, 1), availH / Math.max(sourceHeight, 1));
  const displayLongEdge = Math.ceil(sourceLongEdge * fitScale * dpr);
  const withZoomHeadroom = Math.ceil(displayLongEdge * 2);
  return Math.max(2, Math.min(cappedSafe, Math.max(PREVIEW_MIN_LONG_EDGE, withZoomHeadroom)));
}

export type EditorMode = 'adjust' | 'effects' | 'presets' | 'masks';

export type MaskToolKind = 'brush' | 'linear' | 'radial';

export interface BrushToolState {
  readonly tool: MaskToolKind;
  readonly size: number;
  readonly feather: number;
  readonly flow: number;
  readonly erase: boolean;
}

export type PhotoEditorSource =
  | { readonly kind: 'remote'; readonly photoId: string; readonly galleryId?: string; readonly originalFilename?: string }
  | { readonly kind: 'local'; readonly file: File };

export interface UsePhotoEditorArgs {
  readonly source: PhotoEditorSource;
  readonly onSaved?: () => void;
}

function createId(): string {
  return `mask_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sourceKey(source: PhotoEditorSource): string {
  if (source.kind === 'local') return `local:${source.file.name}:${source.file.size}:${source.file.lastModified}`;
  return `remote:${source.photoId}`;
}

function sourceFilename(source: PhotoEditorSource): string | undefined {
  if (source.kind === 'local') return source.file.name;
  return source.originalFilename;
}

export function usePhotoEditor({ source, onSaved }: UsePhotoEditorArgs) {
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryState<PhotoEditSettings>>(() => createHistory(createDefaultSettings()));
  const [mode, setMode] = useState<EditorMode>('adjust');
  const [beforeAfter, setBeforeAfter] = useState(false);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [activeMaskId, setActiveMaskIdState] = useState<string | null>(null);
  const [maskOverlayVisible, setMaskOverlayVisible] = useState(true);
  const [paintOriginUv, setPaintOriginUv] = useState<{ x: number; y: number } | null>(null);
  const [tipUv, setTipUv] = useState<{ x: number; y: number } | null>(null);
  type MaskShape =
    | { kind: 'linear'; originX: number; originY: number; dirX: number; dirY: number }
    | { kind: 'radial'; cx: number; cy: number; radius: number };
  const shapeByMaskRef = useRef(new Map<string, MaskShape>());

  function syncMaskGuides(maskId: string | null) {
    if (!maskId) {
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    const mask = history.present.masks.find((item) => item.id === maskId);
    const shape = shapeByMaskRef.current.get(maskId);
    if (!mask || !shape || mask.width <= 0 || mask.height <= 0) {
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    if (shape.kind === 'radial') {
      setBrushState((current) => (current.tool === 'radial' ? current : { ...current, tool: 'radial' }));
      setPaintOriginUv({ x: shape.cx / mask.width, y: shape.cy / mask.height });
      setTipUv({ x: (shape.cx + shape.radius) / mask.width, y: shape.cy / mask.height });
      return;
    }
    setBrushState((current) => (current.tool === 'linear' ? current : { ...current, tool: 'linear' }));
    setPaintOriginUv({ x: shape.originX / mask.width, y: shape.originY / mask.height });
    setTipUv({
      x: (shape.originX + shape.dirX) / mask.width,
      y: (shape.originY + shape.dirY) / mask.height,
    });
  }

  function setActiveMaskId(id: string | null) {
    setActiveMaskIdState(id);
    if (id) setMaskOverlayVisible(true);
    syncMaskGuides(id);
  }

  function setEditorMode(next: EditorMode) {
    setMode(next);
    if (next === 'masks') setMaskOverlayVisible(true);
  }
  const [brush, setBrushState] = useState<BrushToolState>({
    tool: 'brush',
    size: 40,
    feather: 50,
    flow: 70,
    erase: false,
  });
  const brushRef = useRef(brush);
  useEffect(() => {
    brushRef.current = brush;
  }, [brush]);

  function rebakeLastShape(feather: number) {
    if (!activeMaskId) return;
    const shape = shapeByMaskRef.current.get(activeMaskId);
    if (!shape) return;
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    if (!mask) return;

    const alpha = new Uint8Array(mask.width * mask.height);
    if (shape.kind === 'linear') {
      fillLinearMask(
        alpha,
        mask.width,
        mask.height,
        shape.originX,
        shape.originY,
        shape.dirX,
        shape.dirY,
        feather
      );
    } else {
      fillRadialMask(alpha, mask.width, mask.height, shape.cx, shape.cy, shape.radius, feather);
    }

    if (strokeMaskIdRef.current === activeMaskId) {
      strokeAlphaRef.current = alpha;
    }

    const alphaBase64 = uint8ToBase64(alpha);
    setHistory((current) => {
      const currentMask = current.present.masks.find((item) => item.id === activeMaskId);
      if (!currentMask) return current;
      return {
        ...current,
        present: clampSettings({
          ...current.present,
          masks: current.present.masks.map((item) =>
            item.id === activeMaskId ? { ...item, alphaBase64 } : item
          ),
        }),
      };
    });
  }

  function beginMaskFeatherAdjust() {
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    if (!mask || brush.tool !== 'linear') return;
    setMaskOverlayVisible(true);
    strokeMaskIdRef.current = mask.id;
    strokeStartRef.current = settings;
    shapeGestureRef.current = 'transform';
    strokeAlphaRef.current = base64ToUint8(mask.alphaBase64);
  }

  function setBrush(patch: Partial<BrushToolState>) {
    const nextTool = patch.tool ?? brush.tool;
    setBrushState((current) => ({ ...current, ...patch }));
    if (patch.feather !== undefined && nextTool === 'linear') {
      const shape = activeMaskId ? shapeByMaskRef.current.get(activeMaskId) : undefined;
      const mask = settings.masks.find((item) => item.id === activeMaskId);
      if (shape?.kind === 'linear' && mask) {
        const len = Math.hypot(shape.dirX, shape.dirY);
        const nx = len > 1e-6 ? shape.dirX / len : 0;
        const ny = len > 1e-6 ? shape.dirY / len : 1;
        const featherPx = (Math.max(0, patch.feather) / 100) * Math.hypot(mask.width, mask.height);
        setPaintOriginUv({ x: shape.originX / mask.width, y: shape.originY / mask.height });
        setTipUv({
          x: (shape.originX + nx * featherPx) / mask.width,
          y: (shape.originY + ny * featherPx) / mask.height,
        });
      }
      rebakeLastShape(patch.feather);
    } else if (patch.feather !== undefined && nextTool === 'radial') {
      rebakeLastShape(patch.feather);
    }
  }
  const [previewLayoutTick, setPreviewLayoutTick] = useState(0);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRendererRef = useRef<PhotoEditorRenderer | null>(null);
  const sourceSizeRef = useRef({ width: 0, height: 0 });
  const renderFrameRef = useRef(0);
  const strokeAlphaRef = useRef<Uint8Array | null>(null);
  const strokeMaskIdRef = useRef<string | null>(null);
  const strokeStartRef = useRef<PhotoEditSettings | null>(null);
  const shapeStartUvRef = useRef<{ x: number; y: number } | null>(null);
  const shapeGestureRef = useRef<'create' | 'transform'>('create');

  const settings = history.present;
  const activeMask = settings.masks.find((mask) => mask.id === activeMaskId) ?? null;

  const originalFilename = sourceFilename(source);
  const loadKey = sourceKey(source);

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const { signal } = abortController;

    type LoadedSource =
      | { readonly kind: 'raster'; readonly bitmap: ImageBitmap }
      | { readonly kind: 'raw'; readonly image: FloatImage };

    async function loadLocal(file: File): Promise<LoadedSource> {
      if (isRawFilename(file.name)) {
        return { kind: 'raw', image: await decodeRawBytesToFloat(await file.arrayBuffer()) };
      }
      return { kind: 'raster', bitmap: await decodeRasterBitmap(file) };
    }

    async function loadRemote(photoId: string, remoteFilename?: string): Promise<LoadedSource> {
      const metaResponse = await fetch(`/api/admin/photos/${photoId}/meta`, { cache: 'no-store', signal });
      const meta = metaResponse.ok
        ? ((await metaResponse.json()) as { sourceKind?: string; hasFloatCache?: boolean; filename?: string | null })
        : { sourceKind: 'raster', hasFloatCache: false, filename: remoteFilename };

      const filenameHint = meta.filename ?? remoteFilename ?? '';
      const isRaw = meta.sourceKind === 'raw' || isRawFilename(filenameHint);

      if (isRaw) {
        if (meta.hasFloatCache) {
          const cacheResponse = await fetch(`/api/admin/photos/${photoId}/float-cache`, {
            cache: 'no-store',
            signal,
          });
          if (cacheResponse.ok) {
            const floatImage = decodeFloatImageCache(await cacheResponse.arrayBuffer());
            if (floatImage) return { kind: 'raw', image: floatImage };
          }
        }

        const response = await fetch(`/api/admin/photos/${photoId}/source`, { cache: 'no-store', signal });
        if (!response.ok) throw new Error('Failed to load photo source');
        const floatImage = await decodeRawBytesToFloat(await response.arrayBuffer());

        const cacheBody = encodeFloatImageCache(floatImage);
        void fetch(`/api/admin/photos/${photoId}/meta`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: cacheBody,
          signal,
        });

        if (!meta.hasFloatCache) {
          const previewBlob = await floatImageToJpegBlob(floatImage);
          void fetch(`/api/admin/photos/${photoId}/meta`, {
            method: 'PUT',
            headers: { 'Content-Type': 'image/jpeg' },
            body: previewBlob,
            signal,
          });
        }

        return { kind: 'raw', image: floatImage };
      }

      const response = await fetch(`/api/admin/photos/${photoId}/source`, { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Failed to load photo source');
      const contentType = response.headers.get('Content-Type') ?? '';
      const bytes = await response.arrayBuffer();
      const typedBlob = new Blob([bytes], {
        type: contentType && contentType !== 'application/octet-stream' ? contentType : 'image/jpeg',
      });
      return { kind: 'raster', bitmap: await decodeRasterBitmap(typedBlob) };
    }

    async function load() {
      if (!isWebGL2Supported()) {
        setErrorMessage('This browser does not support WebGL2, which is required for photo editing.');
        setLoadState('error');
        return;
      }

      setLoadState('loading');
      setErrorMessage(null);

      const loadPromise =
        source.kind === 'local'
          ? loadLocal(source.file)
          : loadRemote(source.photoId, source.originalFilename);

      await loadPromise
        .then((loaded) => {
          if (cancelled) {
            if (loaded.kind === 'raster') loaded.bitmap.close();
            return;
          }

          sourceSizeRef.current =
            loaded.kind === 'raster'
              ? { width: loaded.bitmap.width, height: loaded.bitmap.height }
              : { width: loaded.image.width, height: loaded.image.height };

          previewRendererRef.current?.destroy();
          previewRendererRef.current = null;

          if (previewCanvasRef.current) {
            const renderer = new PhotoEditorRenderer(previewCanvasRef.current);
            if (loaded.kind === 'raster') {
              renderer.loadImage(loaded.bitmap, loaded.bitmap.width, loaded.bitmap.height);
              loaded.bitmap.close();
            } else {
              renderer.loadFloatImage(loaded.image.data, loaded.image.width, loaded.image.height);
            }
            previewRendererRef.current = renderer;
          } else if (loaded.kind === 'raster') {
            loaded.bitmap.close();
          }

          if (cancelled) return;

          const draft = loadEditorDraft(loadKey);
          if (cancelled) return;
          if (draft) {
            setHistory(draft.history);
            setActiveMaskId(
              draft.activeMaskId && draft.history.present.masks.some((mask) => mask.id === draft.activeMaskId)
                ? draft.activeMaskId
                : (draft.history.present.masks[0]?.id ?? null)
            );
          } else {
            setHistory(createHistory(createDefaultSettings()));
            setActiveMaskId(null);
          }
          setLoadState('ready');
        })
        .catch((error: unknown) => {
          if (cancelled || signal.aborted) return;
          setErrorMessage(error instanceof Error ? error.message : 'Failed to load photo');
          setLoadState('error');
        });
    }

    void load();

    return () => {
      cancelled = true;
      abortController.abort();
      previewRendererRef.current?.destroy();
      previewRendererRef.current = null;
    };
    // loadKey uniquely identifies the source; re-run only when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [loadKey]);

  useEffect(() => {
    let cancelled = false;
    listPhotoPresetsAction()
      .then((presets) => {
        if (!cancelled) setCustomPresets(presets);
      })
      .catch(() => {
        if (!cancelled) setCustomPresets([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loadState !== 'ready') return;

    const timeoutId = window.setTimeout(() => {
      saveEditorDraft(loadKey, history, activeMaskId);
    }, DRAFT_SAVE_DEBOUNCE_MS);

    function flushDraft() {
      saveEditorDraft(loadKey, history, activeMaskId);
    }

    window.addEventListener('pagehide', flushDraft);
    window.addEventListener('beforeunload', flushDraft);

    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('pagehide', flushDraft);
      window.removeEventListener('beforeunload', flushDraft);
    };
  }, [history, activeMaskId, loadKey, loadState]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      setPreviewLayoutTick((tick) => tick + 1);
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, [loadState]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    const renderer = previewRendererRef.current;
    const canvas = previewCanvasRef.current;
    if (!renderer || !canvas) return;

    const previewSettings = !beforeAfter
      ? settings
      : clampSettings({
          ...createDefaultSettings(settings.effects.grainSeed),
          crop: settings.crop,
        });

    const overlay =
      !beforeAfter && mode === 'masks' && activeMaskId && maskOverlayVisible
        ? { maskId: activeMaskId }
        : null;

    cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = requestAnimationFrame(() => {
      const maxLongEdge = previewMaxLongEdge(
        canvas,
        sourceSizeRef.current.width,
        sourceSizeRef.current.height,
        renderer.getMaxSafeDimension()
      );
      renderPreview(
        renderer,
        sourceSizeRef.current.width,
        sourceSizeRef.current.height,
        previewSettings,
        maxLongEdge,
        overlay
      );
    });

    return () => cancelAnimationFrame(renderFrameRef.current);
  }, [settings, beforeAfter, loadState, mode, activeMaskId, maskOverlayVisible, previewLayoutTick]);

  function commit(next: PhotoEditSettings) {
    setHistory((current) => pushHistory(current, clampSettings(next)));
  }

  function updateDraft(next: PhotoEditSettings) {
    setHistory((current) => ({ ...current, present: clampSettings(next) }));
  }

  function setAdjustment(key: AdjustmentKey, value: number, options?: { commit?: boolean }) {
    setHistory((current) => {
      const next = clampSettings({
        ...current.present,
        adjustments: {
          ...current.present.adjustments,
          [key]: clampAdjustment(key, value),
        },
      });
      if (options?.commit) return pushHistory(current, next);
      return { ...current, present: next };
    });
  }

  function setEffect(key: EffectSliderKey, value: number, options?: { commit?: boolean }) {
    setHistory((current) => {
      const next = clampSettings({
        ...current.present,
        effects: {
          ...current.present.effects,
          [key]: clampEffect(key, value),
        },
      });
      if (options?.commit) return pushHistory(current, next);
      return { ...current, present: next };
    });
  }

  function setColorWheel(region: ColorWheelRegion, hue: number, saturation: number, options?: { commit?: boolean }) {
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

  function updateMaskLocal(
    updater: (local: LocalAdjustSettings) => LocalAdjustSettings,
    options?: { commit?: boolean }
  ) {
    if (!activeMaskId) return;
    setMaskOverlayVisible(false);
    const next: PhotoEditSettings = {
      ...settings,
      masks: settings.masks.map((mask) =>
        mask.id === activeMaskId ? { ...mask, settings: updater(mask.settings) } : mask
      ),
    };
    if (options?.commit) commit(next);
    else updateDraft(next);
  }

  function setMaskAdjustment(key: AdjustmentKey, value: number, options?: { commit?: boolean }) {
    if (key === 'clarity' || key === 'texture') return;
    updateMaskLocal(
      (local) => ({
        ...local,
        adjustments: { ...local.adjustments, [key]: clampAdjustment(key, value) },
      }),
      options
    );
  }

  function setMaskColorWheel(region: ColorWheelRegion, hue: number, saturation: number, options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        colorGrading: {
          ...local.colorGrading,
          [region]: {
            ...local.colorGrading[region],
            hue: clampColorWheel('hue', hue),
            saturation: clampColorWheel('saturation', saturation),
          },
        },
      }),
      options
    );
  }

  function setMaskColorWheelLuminance(region: ColorWheelRegion, value: number, options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        colorGrading: {
          ...local.colorGrading,
          [region]: {
            ...local.colorGrading[region],
            luminance: clampColorWheel('luminance', value),
          },
        },
      }),
      options
    );
  }

  function setMaskColorGradingGlobal(key: ColorGradingGlobalKey, value: number, options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        colorGrading: {
          ...local.colorGrading,
          [key]: clampColorGradingGlobal(key, value),
        },
      }),
      options
    );
  }

  function setMaskHsl(band: HslBand, channel: HslChannel, value: number, options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        hsl: {
          ...local.hsl,
          [band]: {
            ...local.hsl[band],
            [channel]: clampHslChannel(channel, value),
          },
        },
      }),
      options
    );
  }

  function setMaskCurvePoints(channel: CurveChannel, points: readonly CurvePoint[], options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        curves: clampCurvesSettings({
          ...local.curves,
          [channel]: points,
        }),
      }),
      options
    );
  }

  function setMaskOrtonAmount(value: number, options?: { commit?: boolean }) {
    updateMaskLocal(
      (local) => ({
        ...local,
        ortonAmount: clampEffect('ortonAmount', value),
      }),
      options
    );
  }

  function addMask() {
    const dims = maskDimensionsForSource(sourceSizeRef.current.width, sourceSizeRef.current.height);
    const id = createId();
    const mask = createEmptyMask(id, `Mask ${settings.masks.length + 1}`, dims.width, dims.height);
    commit({ ...settings, masks: [...settings.masks, mask] });
    setActiveMaskId(id);
  }

  function deleteMask(maskId: string) {
    shapeByMaskRef.current.delete(maskId);
    const nextMasks = settings.masks.filter((mask) => mask.id !== maskId);
    commit({ ...settings, masks: nextMasks });
    if (activeMaskId === maskId) setActiveMaskId(nextMasks[0]?.id ?? null);
  }

  function renameMask(maskId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    commit({
      ...settings,
      masks: settings.masks.map((mask) => (mask.id === maskId ? { ...mask, name: trimmed } : mask)),
    });
  }

  function setMaskInvert(maskId: string, invert: boolean) {
    commit({
      ...settings,
      masks: settings.masks.map((mask) => (mask.id === maskId ? { ...mask, invert } : mask)),
    });
  }

  function setMaskAmount(maskId: string, amount: number, options?: { commit?: boolean }) {
    setMaskOverlayVisible(true);
    setHistory((current) => {
      const next = clampSettings({
        ...current.present,
        masks: current.present.masks.map((mask) =>
          mask.id === maskId ? { ...mask, amount: Math.min(100, Math.max(0, amount)) } : mask
        ),
      });
      if (options?.commit) return pushHistory(current, next);
      return { ...current, present: next };
    });
  }

  function applyShapeAt(uvX: number, uvY: number) {
    const maskId = strokeMaskIdRef.current;
    const startUv = shapeStartUvRef.current;
    if (!maskId || !startUv) return;
    const tool = brushRef.current.tool;
    const feather = brushRef.current.feather;
    const gesture = shapeGestureRef.current;

    const mask = settings.masks.find((item) => item.id === maskId);
    if (!mask) return;

    const alpha = new Uint8Array(mask.width * mask.height);
    const x0 = startUv.x * mask.width;
    const y0 = startUv.y * mask.height;
    const x1 = uvX * mask.width;
    const y1 = uvY * mask.height;

    let syncedLinearFeather: number | null = null;

    if (tool === 'linear') {
      const dirX = x1 - x0;
      const dirY = y1 - y0;
      const dragLen = Math.hypot(dirX, dirY);
      const diagonal = Math.hypot(mask.width, mask.height) || 1;
      const featherFromDrag = (dragLen / diagonal) * 100;
      const linearFeather = gesture === 'create' ? featherFromDrag : feather;
      if (gesture === 'create') syncedLinearFeather = linearFeather;
      fillLinearMask(alpha, mask.width, mask.height, x0, y0, dirX, dirY, linearFeather);
      shapeByMaskRef.current.set(maskId, { kind: 'linear', originX: x0, originY: y0, dirX, dirY });
    } else if (tool === 'radial') {
      const radius = Math.hypot(x1 - x0, y1 - y0);
      fillRadialMask(alpha, mask.width, mask.height, x0, y0, radius, feather);
      shapeByMaskRef.current.set(maskId, { kind: 'radial', cx: x0, cy: y0, radius });
    } else {
      return;
    }

    strokeAlphaRef.current = alpha;
    const alphaBase64 = uint8ToBase64(alpha);

    setHistory((current) => {
      const currentMask = current.present.masks.find((item) => item.id === maskId);
      if (!currentMask) return current;
      const next = clampSettings({
        ...current.present,
        masks: current.present.masks.map((item) =>
          item.id === maskId ? { ...item, alphaBase64 } : item
        ),
      });
      return { ...current, present: next };
    });

    if (syncedLinearFeather !== null) {
      setBrushState((current) =>
        current.tool === 'linear' ? { ...current, feather: syncedLinearFeather } : current
      );
    }
  }

  function applyBrushAt(uvX: number, uvY: number) {
    const maskId = strokeMaskIdRef.current ?? activeMaskId;
    const alpha = strokeAlphaRef.current;
    if (!maskId || !alpha) return;
    const brushState = brushRef.current;

    setHistory((current) => {
      const mask = current.present.masks.find((item) => item.id === maskId);
      if (!mask) return current;

      const cx = uvX * mask.width;
      const cy = uvY * mask.height;
      const radius = (brushState.size / 100) * Math.min(mask.width, mask.height) * 0.25;
      paintBrushStamp(alpha, mask.width, mask.height, cx, cy, {
        size: radius * 2,
        feather: brushState.feather,
        flow: brushState.flow,
        erase: brushState.erase,
      });

      const next = clampSettings({
        ...current.present,
        masks: current.present.masks.map((item) =>
          item.id === maskId ? { ...item, alphaBase64: uint8ToBase64(alpha) } : item
        ),
      });
      return { ...current, present: next };
    });
  }

  function beginMaskStroke(uvX: number, uvY: number) {
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    if (!mask) return;
    setMaskOverlayVisible(true);
    strokeMaskIdRef.current = mask.id;
    strokeStartRef.current = settings;
    shapeStartUvRef.current = { x: uvX, y: uvY };
    shapeGestureRef.current = 'create';

    if (brushRef.current.tool === 'brush') {
      shapeByMaskRef.current.delete(mask.id);
      const alpha = base64ToUint8(mask.alphaBase64);
      strokeAlphaRef.current = alpha;
      applyBrushAt(uvX, uvY);
      return;
    }

    strokeAlphaRef.current = new Uint8Array(mask.width * mask.height);
    applyShapeAt(uvX, uvY);
  }

  function beginMaskShapeMove(originX: number, originY: number, tipX: number, tipY: number) {
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    if (!mask || (brushRef.current.tool !== 'linear' && brushRef.current.tool !== 'radial')) return;
    setMaskOverlayVisible(true);
    strokeMaskIdRef.current = mask.id;
    strokeStartRef.current = settings;
    shapeStartUvRef.current = { x: originX, y: originY };
    shapeGestureRef.current = 'transform';
    strokeAlphaRef.current = new Uint8Array(mask.width * mask.height);
    applyShapeAt(tipX, tipY);
  }

  function continueMaskStroke(uvX: number, uvY: number) {
    if (brushRef.current.tool === 'brush') {
      applyBrushAt(uvX, uvY);
      return;
    }
    applyShapeAt(uvX, uvY);
  }

  function continueMaskShapeMove(originX: number, originY: number, tipX: number, tipY: number) {
    if (brushRef.current.tool !== 'linear' && brushRef.current.tool !== 'radial') return;
    shapeStartUvRef.current = { x: originX, y: originY };
    applyShapeAt(tipX, tipY);
  }

  function endMaskStroke() {
    const maskId = strokeMaskIdRef.current;
    const start = strokeStartRef.current;
    if (!maskId || !start) return;
    strokeAlphaRef.current = null;
    strokeMaskIdRef.current = null;
    strokeStartRef.current = null;
    shapeStartUvRef.current = null;
    setHistory((current) => ({
      past: [...current.past, start],
      present: current.present,
      future: [],
    }));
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
    setHistory((current) => {
      const next = undoHistory(current);
      return { ...next, present: clampSettings(next.present) };
    });
  }

  function redo() {
    setHistory((current) => {
      const next = redoHistory(current);
      return { ...next, present: clampSettings(next.present) };
    });
  }

  function resetAll() {
    const next = createDefaultSettings(settings.effects.grainSeed);
    setHistory(createHistory(next));
    setActiveMaskId(null);
    clearEditorDraft(loadKey);
  }

  const isDirty = history.past.length > 0;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const outputExtension = 'jpg';
  const isLocal = source.kind === 'local';
  const defaultGalleryId = source.kind === 'remote' ? source.galleryId : undefined;
  const [saveFilename, setSaveFilename] = useState(() => defaultEditFilename(originalFilename, outputExtension));
  const [filenameBasis, setFilenameBasis] = useState(originalFilename);
  if (originalFilename !== filenameBasis) {
    setFilenameBasis(originalFilename);
    setSaveFilename(defaultEditFilename(originalFilename, outputExtension));
  }

  async function exportBlob() {
    const renderer = previewRendererRef.current;
    if (!renderer) throw new Error('Editor is not ready');
    return exportEditedBlob(
      renderer,
      sourceSizeRef.current.width,
      sourceSizeRef.current.height,
      settings,
      EXPORT_MIME,
      EXPORT_QUALITY
    );
  }

  async function download(filename: string) {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    let objectUrl: string | null = null;
    const outcome = await exportBlob()
      .then((blob) => {
        const finalName = ensureExtension(filename, outputExtension);
        objectUrl = URL.createObjectURL(blob);
        triggerDownload(objectUrl, finalName);
        return { ok: true as const };
      })
      .catch((error: unknown) => ({ ok: false as const, error }))
      .finally(() => {
        if (objectUrl) {
          const url = objectUrl;
          window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        }
        isSavingRef.current = false;
        setIsSaving(false);
      });
    if (!outcome.ok) throw outcome.error;
  }

  async function saveToGallery(filename: string, galleryId: string) {
    if (!galleryId) throw new Error('Gallery is required');
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    const outcome = await exportBlob()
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
          return { ok: false as const, error: new Error('Failed to upload edited photo') };
        }

        await sendPhotoAction({ r2Key: key, galleryId, filename: finalName });
        onSaved?.();
        return { ok: true as const };
      })
      .catch((error: unknown) => ({ ok: false as const, error }))
      .finally(() => {
        isSavingRef.current = false;
        setIsSaving(false);
      });
    if (!outcome.ok) throw outcome.error;
  }

  return {
    loadState,
    errorMessage,
    mode,
    setMode: setEditorMode,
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
    activeMaskId,
    setActiveMaskId,
    activeMask,
    brush,
    setBrush,
    paintOriginUv,
    setPaintOriginUv,
    tipUv,
    setTipUv,
    addMask,
    deleteMask,
    renameMask,
    setMaskInvert,
    setMaskAmount,
    setMaskAdjustment,
    setMaskColorWheel,
    setMaskColorWheelLuminance,
    setMaskColorGradingGlobal,
    setMaskHsl,
    setMaskCurvePoints,
    setMaskOrtonAmount,
    beginMaskStroke,
    beginMaskShapeMove,
    beginMaskFeatherAdjust,
    continueMaskStroke,
    continueMaskShapeMove,
    endMaskStroke,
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
    isLocal,
    defaultGalleryId,
    download,
    saveToGallery,
    saveFilename,
    setSaveFilename,
    outputExtension,
    editorSessionId: loadKey,
  };
}
