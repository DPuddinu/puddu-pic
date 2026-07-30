'use client';

import { startTransition, useEffect, useRef, useState } from 'react';
import { createPrefixedId } from '@/lib/math';
import { getErrorMessage } from '@/lib/utils';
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
  createAiMaskComponent,
  createBrushComponent,
  createColorRangeComponent,
  createDefaultSettings,
  createEmptyMask,
  createLinearComponent,
  createLuminanceRangeComponent,
  createRadialComponent,
  extractPresetSettings,
  serializePhotoEditSettings,
  uint8ToBase64,
  type AdjustmentKey,
  type AiMaskKind,
  type ColorGradingGlobalKey,
  type ColorWheelRegion,
  type CurveChannel,
  type CurvePoint,
  type EffectSliderKey,
  type HslBand,
  type HslChannel,
  type LocalAdjustSettings,
  type MaskColorRange,
  type MaskCombineMode,
  type MaskComponent,
  type MaskLuminanceRange,
  type EditMask,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';
import {
  chronologicalEntries,
  createHistoryEntry,
  createInitialEditorHistory,
  isPresetHistoryLabel,
  jumpToHistoryIndex,
  MAX_HISTORY_PAST,
  pushHistory,
  pushHistoryIfChanged,
  redoHistory,
  replacePresentHistory,
  undoHistory,
  withPresentSettings,
  type EditorHistory,
  type HistoryEntry,
} from '@/lib/photo-editor/history';
import { BUILT_IN_PRESETS, findBuiltInPreset } from '@/lib/photo-editor/presets';
import { PhotoEditorRenderer } from '@/lib/photo-editor/gl/renderer';
import { renderPreview, exportEditedBlob } from '@/lib/photo-editor/export';
import { isWebGL2Supported } from '@/lib/photo-editor/gl/webgl-utils';
import { defaultEditFilename, ensureExtension, mimeTypeForExtension } from '@/lib/photo-editor/filename';
import {
  decodeFloatImageCacheAsync,
  decodeRasterBitmap,
  decodeRawBytesToFloat,
  encodeFloatImageCache,
  type FloatImage,
} from '@/lib/photo-editor/float-image';
import {
  loadLocalSourceCache,
  putLocalSourceCache,
  savePersistedLocalSourceCache,
} from '@/lib/photo-editor/local-source-cache';
import { isRawFilename } from '@/lib/photo-editor/raw-formats';
import { floatImageToJpegBlob, maskDimensionsForSource, paintBrushStamp } from '@/lib/photo-editor/mask-brush';
import { yieldToMain } from '@/lib/photo-editor/yield-to-main';
import {
  nextComponentName,
  rasterizeComponent,
  rebuildComposedBrushRegion,
  removeMaskComponent,
  replaceMaskComponent,
  composeMaskAlpha,
  upsertMaskComponent,
  type BrushComposeLayer,
} from '@/lib/photo-editor/mask-compose';
import {
  bakeColorRangeAlpha,
  bakeLuminanceRangeAlpha,
  defaultColorRangeFromSample,
  defaultLuminanceRangeFromSample,
  rgbaFromImageBitmap,
  sampleRgbaAtUv,
} from '@/lib/photo-editor/mask-range';
import { runAiMaskJob } from '@/lib/photo-editor/ai-mask-job';
import { clearEditorDraft, loadEditorDraft, saveEditorDraft } from '@/lib/photo-editor/draft-storage';
import { resolveActiveMaskId } from '@/lib/photo-editor/resolve-active-mask';
import {
  applyPreviewSourceToRenderer,
  recoverPreviewRenderer,
  restorePreviewAfterResume,
  type PreviewSourceBackup,
} from '@/lib/photo-editor/gpu-recovery';
import {
  ADJUSTMENT_LABELS,
  EFFECT_LABELS,
  patchAdjustment,
  patchColorGradingGlobal,
  patchColorWheel,
  patchColorWheelLuminance,
  patchCurvePoints,
  patchEffect,
  patchHsl,
  patchMaskAdjustment,
  patchMaskColorGradingGlobal,
  patchMaskColorWheel,
  patchMaskColorWheelLuminance,
  patchMaskCurvePoints,
  patchMaskHsl,
  patchMaskLocal,
  patchMaskOrtonAmount,
} from '@/lib/photo-editor/settings-updaters';
import {
  decodeRetouchBuffers,
  encodeRetouchBuffers,
  paintCloneStamp,
  type RetouchBuffers,
} from '@/lib/photo-editor/retouch-fs';
import { prepareRetouchBuffers } from '@/lib/photo-editor/retouch-prepare';
import { getR2UploadUrlAction } from '@/actions/r2';
import { sendPhotoAction } from '@/actions/photos';
import {
  listPhotoPresetsAction,
  listFavoritePresetIdsAction,
  createPhotoPresetAction,
  updatePhotoPresetAction,
  toggleFavoritePresetAction,
  type CustomPreset,
} from '@/actions/photo-presets';
import {
  createPhotoEditSnapshotAction,
  deletePhotoEditSnapshotAction,
  getPhotoEditAction,
  renamePhotoEditSnapshotAction,
  upsertPhotoEditHistoryAction,
  type PhotoEditSnapshot,
} from '@/actions/photo-edits';
import { triggerDownload } from '@/lib/download';
import { toast } from 'sonner';

const PREVIEW_MIN_LONG_EDGE_DESKTOP = 1500;
const PREVIEW_MIN_LONG_EDGE_MOBILE = 720;
const PREVIEW_RESIZE_DEBOUNCE_MS = 160;
const EXPORT_MIME = 'image/jpeg';
const EXPORT_QUALITY = 1;
const DRAFT_SAVE_DEBOUNCE_MS = 400;
const HISTORY_SAVE_DEBOUNCE_MS = 400;

function isMobileLikeViewport(availW: number, availH: number): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  return Math.min(availW, availH) < 520 || availW < 768;
}

const AI_MASK_LABELS: Record<AiMaskKind, string> = {
  subject: 'AI subject',
  background: 'AI background',
  sky: 'AI sky',
};

function previewMaxLongEdge(
  canvas: HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  maxSafe: number
): number {
  const parent = canvas.parentElement;
  const availW = parent?.clientWidth ?? canvas.clientWidth ?? 0;
  const availH = parent?.clientHeight ?? canvas.clientHeight ?? 0;
  const mobileLike = isMobileLikeViewport(availW, availH);
  const dprCap = mobileLike ? 1.25 : 3;
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, dprCap);
  const minLongEdge = mobileLike ? PREVIEW_MIN_LONG_EDGE_MOBILE : PREVIEW_MIN_LONG_EDGE_DESKTOP;
  const zoomHeadroom = mobileLike ? 1.1 : 2;
  const sourceLongEdge = Math.max(sourceWidth, sourceHeight, 1);
  const cappedSafe = Math.max(2, Math.min(sourceLongEdge, maxSafe));

  if (availW < 2 || availH < 2) {
    return Math.min(cappedSafe, minLongEdge);
  }

  const fitScale = Math.min(availW / Math.max(sourceWidth, 1), availH / Math.max(sourceHeight, 1));
  const displayLongEdge = Math.ceil(sourceLongEdge * fitScale * dpr);
  const withZoomHeadroom = Math.ceil(displayLongEdge * zoomHeadroom);
  return Math.max(2, Math.min(cappedSafe, Math.max(minLongEdge, withZoomHeadroom)));
}

export type EditorMode = 'adjust' | 'effects' | 'presets' | 'masks' | 'history';

export type MaskToolKind = 'brush' | 'linear' | 'radial' | 'colorRange' | 'luminanceRange';

const MASK_TOOL_LABELS: Record<MaskToolKind, string> = {
  brush: 'Mask',
  linear: 'Linear',
  radial: 'Radial',
  colorRange: 'Color range',
  luminanceRange: 'Luminance range',
};

export interface BrushToolState {
  readonly tool: MaskToolKind;
  readonly size: number;
  readonly feather: number;
  readonly flow: number;
  readonly erase: boolean;
  readonly combineMode: MaskCombineMode | null;
}

export interface RetouchToolState {
  readonly medianRadius: number;
  readonly layer: 'color' | 'texture' | 'both';
  readonly size: number;
  readonly feather: number;
  readonly opacity: number;
  readonly sourceUv: { x: number; y: number } | null;
  readonly pickSource: boolean;
  readonly workingWidth: number;
  readonly workingHeight: number;
}

function createComponentId(): string {
  return createPrefixedId('comp');
}

export type PhotoEditorSource =
  | { readonly kind: 'remote'; readonly photoId: string; readonly galleryId?: string; readonly originalFilename?: string }
  | { readonly kind: 'local'; readonly file: File };

export interface UsePhotoEditorArgs {
  readonly source: PhotoEditorSource;
  readonly onSaved?: () => void;
}

function createId(): string {
  return createPrefixedId('mask');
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
  const [history, setHistory] = useState<EditorHistory>(() => createInitialEditorHistory());
  const [draftSettings, setDraftSettings] = useState<PhotoEditSettings | null>(null);
  const [mode, setMode] = useState<EditorMode>('adjust');
  const [beforeAfter, setBeforeAfter] = useState(false);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>([]);
  const [favoritePresetIds, setFavoritePresetIds] = useState<readonly string[]>([]);
  const [snapshots, setSnapshots] = useState<PhotoEditSnapshot[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [activeMaskId, setActiveMaskIdState] = useState<string | null>(null);
  const [activeComponentId, setActiveComponentIdState] = useState<string | null>(null);
  const [pendingNewComponent, setPendingNewComponent] = useState(false);
  const [maskOverlayVisible, setMaskOverlayVisible] = useState(true);
  const [paintOriginUv, setPaintOriginUv] = useState<{ x: number; y: number } | null>(null);
  const [tipUv, setTipUv] = useState<{ x: number; y: number } | null>(null);
  const [aiMaskLoading, setAiMaskLoading] = useState(false);
  const [aiMaskError, setAiMaskError] = useState<string | null>(null);
  const segmentationBitmapRef = useRef<ImageBitmap | null>(null);
  const maskSourceRgbaRef = useRef<{
    data: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);
  const aiMaskInFlightRef = useRef(false);

  function ensureMaskSourceRgba(width: number, height: number) {
    const cached = maskSourceRgbaRef.current;
    if (cached && cached.width === width && cached.height === height) return cached;
    const bitmap = segmentationBitmapRef.current;
    if (!bitmap) return null;
    const data = rgbaFromImageBitmap(bitmap, width, height);
    const next = { data, width, height };
    maskSourceRgbaRef.current = next;
    return next;
  }

  function syncMaskGuides(maskId: string | null, componentId: string | null) {
    if (!maskId || !componentId) {
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    const mask = history.present.settings.masks.find((item) => item.id === maskId);
    const component = mask?.components.find((item) => item.id === componentId);
    if (!mask || !component || mask.width <= 0 || mask.height <= 0) {
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    if (component.kind === 'radial' && component.radial) {
      setBrushState((current) => ({
        ...current,
        tool: 'radial',
        feather: component.radial!.feather,
      }));
      setPaintOriginUv({ x: component.radial.cx / mask.width, y: component.radial.cy / mask.height });
      setTipUv({
        x: (component.radial.cx + component.radial.radius) / mask.width,
        y: component.radial.cy / mask.height,
      });
      return;
    }
    if (component.kind === 'linear' && component.linear) {
      setBrushState((current) => ({
        ...current,
        tool: 'linear',
        feather: component.linear!.feather,
      }));
      setPaintOriginUv({ x: component.linear.originX / mask.width, y: component.linear.originY / mask.height });
      setTipUv({
        x: (component.linear.originX + component.linear.dirX) / mask.width,
        y: (component.linear.originY + component.linear.dirY) / mask.height,
      });
      return;
    }
    if (component.kind === 'subject' || component.kind === 'background' || component.kind === 'sky') {
      setBrushState((current) => ({
        ...current,
        feather: component.feather ?? 0,
      }));
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    if (component.kind === 'colorRange' || component.kind === 'luminanceRange') {
      const tool = component.kind;
      const softness =
        tool === 'colorRange'
          ? (component.colorRange?.softness ?? 40)
          : (component.luminanceRange?.softness ?? 20);
      setBrushState((current) => ({
        ...current,
        tool,
        feather: softness,
      }));
      setPaintOriginUv(null);
      setTipUv(null);
      return;
    }
    if (component.kind === 'brush') {
      setBrushState((current) => (current.tool === 'brush' ? current : { ...current, tool: 'brush' }));
    }
    setPaintOriginUv(null);
    setTipUv(null);
  }

  function setActiveComponentId(id: string | null) {
    setActiveComponentIdState(id);
    setPendingNewComponent(false);
    setBrushState((current) => (current.combineMode === null ? current : { ...current, combineMode: null }));
    if (id) setMaskOverlayVisible(true);
    syncMaskGuides(activeMaskId, id);
  }

  function setActiveMaskId(id: string | null) {
    setActiveMaskIdState(id);
    setPendingNewComponent(false);
    const mask = id ? history.present.settings.masks.find((item) => item.id === id) : null;
    const nextCombineMode: MaskCombineMode | null =
      mask && mask.components.length === 0 && mask.combineWithPrevious ? mask.combineWithPrevious : null;
    setBrushState((current) =>
      current.combineMode === nextCombineMode ? current : { ...current, combineMode: nextCombineMode }
    );
    if (id) setMaskOverlayVisible(true);
    const nextComponentId = mask?.components[0]?.id ?? null;
    setActiveComponentIdState(nextComponentId);
    syncMaskGuides(id, nextComponentId);
  }

  function setEditorMode(next: EditorMode) {
    setMode(next);
    if (next === 'masks') {
      setActiveMaskIdState(null);
      setActiveComponentIdState(null);
      setPendingNewComponent(false);
      setPaintOriginUv(null);
      setTipUv(null);
      setMaskOverlayVisible(true);
      syncMaskGuides(null, null);
    }
    if (next === 'effects') {
      setTipUv(null);
      setMaskOverlayVisible(false);
    }
  }
  const [brush, setBrushState] = useState<BrushToolState>({
    tool: 'brush',
    size: 40,
    feather: 50,
    flow: 70,
    erase: false,
    combineMode: null,
  });
  const brushRef = useRef(brush);
  useEffect(() => {
    brushRef.current = brush;
  }, [brush]);

  const [retouchTool, setRetouchToolState] = useState<RetouchToolState>({
    medianRadius: 5,
    layer: 'color',
    size: 40,
    feather: 60,
    opacity: 100,
    sourceUv: null,
    pickSource: false,
    workingWidth: 0,
    workingHeight: 0,
  });
  const retouchToolRef = useRef(retouchTool);
  useEffect(() => {
    retouchToolRef.current = retouchTool;
  }, [retouchTool]);
  const retouchBuffersRef = useRef<RetouchBuffers | null>(null);
  const retouchStrokeStartRef = useRef<HistoryEntry | null>(null);
  const retouchCloneOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const retouchLastStampRef = useRef<{ x: number; y: number } | null>(null);
  const [retouchPreparing, setRetouchPreparing] = useState(false);

  function setRetouchTool(patch: Partial<RetouchToolState>) {
    setRetouchToolState((current) => ({ ...current, ...patch }));
  }

  function updateMaskInHistory(maskId: string, updater: (mask: EditMask) => EditMask) {
    setHistory((current) => {
      const currentMask = current.present.settings.masks.find((item) => item.id === maskId);
      if (!currentMask) return current;
      return {
        ...current,
        present: withPresentSettings(
          current.present,
          clampSettings({
            ...current.present.settings,
            masks: current.present.settings.masks.map((item) => (item.id === maskId ? updater(item) : item)),
          })
        ),
      };
    });
  }

  function rebakeActiveShapeComponent(feather: number) {
    if (!activeMaskId || !activeComponentId) return;
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    const component = mask?.components.find((item) => item.id === activeComponentId);
    if (!mask || !component) return;

    if (component.kind === 'linear' && component.linear) {
      updateMaskInHistory(mask.id, (item) =>
        replaceMaskComponent(item, component.id, (comp) => ({
          ...comp,
          linear: { ...comp.linear!, feather },
        }))
      );
      return;
    }
    if (component.kind === 'radial' && component.radial) {
      updateMaskInHistory(mask.id, (item) =>
        replaceMaskComponent(item, component.id, (comp) => ({
          ...comp,
          radial: { ...comp.radial!, feather },
        }))
      );
      return;
    }
    if (component.kind === 'subject' || component.kind === 'background' || component.kind === 'sky') {
      updateMaskInHistory(mask.id, (item) =>
        replaceMaskComponent(item, component.id, (comp) => ({
          ...comp,
          feather,
        }))
      );
      return;
    }
    if (component.kind === 'colorRange' && component.colorRange) {
      rebakeRangeComponent(
        mask.id,
        component.id,
        (comp) => ({
          ...comp,
          colorRange: { ...comp.colorRange!, softness: feather },
        }),
        'Color range'
      );
      return;
    }
    if (component.kind === 'luminanceRange' && component.luminanceRange) {
      rebakeRangeComponent(
        mask.id,
        component.id,
        (comp) => ({
          ...comp,
          luminanceRange: { ...comp.luminanceRange!, softness: feather },
        }),
        'Luminance range'
      );
    }
  }

  function beginMaskFeatherAdjust() {
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    const component = mask?.components.find((item) => item.id === activeComponentId);
    if (!mask || !component || brush.tool !== 'linear' || component.kind !== 'linear') return;
    setMaskOverlayVisible(true);
    strokeMaskIdRef.current = mask.id;
    strokeComponentIdRef.current = component.id;
    setDraftSettings(null);
    strokeStartRef.current = history.present;
    shapeGestureRef.current = 'transform';
  }

  function setBrush(patch: Partial<BrushToolState>) {
    if (patch.combineMode !== undefined && patch.combineMode !== brush.combineMode) {
      setPendingNewComponent(patch.combineMode !== null);
    }
    setBrushState((current) => ({ ...current, ...patch }));
    if (patch.feather !== undefined) {
      const mask = settings.masks.find((item) => item.id === activeMaskId);
      const component = mask?.components.find((item) => item.id === activeComponentId);
      if (component?.kind === 'linear' && component.linear && mask) {
        const len = Math.hypot(component.linear.dirX, component.linear.dirY);
        const nx = len > 1e-6 ? component.linear.dirX / len : 0;
        const ny = len > 1e-6 ? component.linear.dirY / len : 1;
        const featherPx = (Math.max(0, patch.feather) / 100) * Math.hypot(mask.width, mask.height);
        setPaintOriginUv({ x: component.linear.originX / mask.width, y: component.linear.originY / mask.height });
        setTipUv({
          x: (component.linear.originX + nx * featherPx) / mask.width,
          y: (component.linear.originY + ny * featherPx) / mask.height,
        });
      }
      rebakeActiveShapeComponent(patch.feather);
    }
  }
  const [previewLayoutTick, setPreviewLayoutTick] = useState(0);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRendererRef = useRef<PhotoEditorRenderer | null>(null);
  const sourceSizeRef = useRef({ width: 0, height: 0 });
  /** CPU-side copy so we can rebuild GPU state after a WebGL context loss (common on mobile PWAs). */
  const previewSourceRef = useRef<PreviewSourceBackup | null>(null);
  const gpuRecoveringRef = useRef(false);
  const gpuResumeTimerRef = useRef(0);
  /** Full-resolution RAW decode; export waits on this when the preview is a half-size proxy. */
  const fullResUpgradeRef = useRef<Promise<FloatImage> | null>(null);
  const fullResAppliedRef = useRef(false);

  function releasePreviewSource() {
    const previous = previewSourceRef.current;
    previewSourceRef.current = null;
    if (previous?.kind === 'raster') previous.bitmap.close();
  }

  function applyPreviewSource(renderer: PhotoEditorRenderer, backup: PreviewSourceBackup) {
    sourceSizeRef.current = applyPreviewSourceToRenderer(renderer, backup);
  }

  function recoverPreviewGpu(force = false) {
    if (gpuRecoveringRef.current) return false;
    const canvas = previewCanvasRef.current;
    const backup = previewSourceRef.current;
    if (!canvas || !backup) return false;

    const existing = previewRendererRef.current;
    if (!force && existing && !existing.isContextLost()) return false;

    gpuRecoveringRef.current = true;
    const renderer = recoverPreviewRenderer({
      canvas,
      backup,
      existing,
      force,
    });
    gpuRecoveringRef.current = false;
    if (!renderer) return false;
    previewRendererRef.current = renderer;
    startTransition(() => {
      setPreviewLayoutTick((tick) => tick + 1);
    });
    return true;
  }

  function restorePreviewGpuAfterResume() {
    if (gpuRecoveringRef.current) return false;
    const canvas = previewCanvasRef.current;
    const backup = previewSourceRef.current;
    if (!canvas || !backup) return false;

    gpuRecoveringRef.current = true;
    const renderer = restorePreviewAfterResume({
      canvas,
      backup,
      existing: previewRendererRef.current,
    });
    gpuRecoveringRef.current = false;
    if (!renderer) return false;
    previewRendererRef.current = renderer;
    startTransition(() => {
      setPreviewLayoutTick((tick) => tick + 1);
    });
    return true;
  }

  function schedulePreviewGpuResume() {
    window.clearTimeout(gpuResumeTimerRef.current);
    gpuResumeTimerRef.current = window.setTimeout(() => {
      requestAnimationFrame(() => {
        restorePreviewGpuAfterResume();
      });
    }, 80);
  }

  async function buildSegmentationBitmap(loaded: {
    readonly kind: 'raster' | 'raw';
    readonly bitmap?: ImageBitmap;
    readonly image?: FloatImage;
  }): Promise<ImageBitmap> {
    const dims = maskDimensionsForSource(
      loaded.kind === 'raster' ? loaded.bitmap!.width : loaded.image!.width,
      loaded.kind === 'raster' ? loaded.bitmap!.height : loaded.image!.height
    );
    if (loaded.kind === 'raw' && loaded.image) {
      const blob = await floatImageToJpegBlob(loaded.image, 0.85);
      return createImageBitmap(blob, {
        resizeWidth: dims.width,
        resizeHeight: dims.height,
        resizeQuality: 'high',
      });
    }
    const bitmap = loaded.bitmap!;
    return createImageBitmap(bitmap, {
      resizeWidth: dims.width,
      resizeHeight: dims.height,
      resizeQuality: 'high',
    });
  }
  const renderFrameRef = useRef(0);
  const strokeAlphaRef = useRef<Uint8Array | null>(null);
  const strokeComposedRef = useRef<Uint8Array | null>(null);
  const strokeBeforeRef = useRef<Uint8Array | null>(null);
  const strokeAfterLayersRef = useRef<BrushComposeLayer[]>([]);
  const strokeBrushModeRef = useRef<MaskCombineMode>('add');
  const strokeBrushInvertRef = useRef(false);
  const strokeMaskWidthRef = useRef(0);
  const strokeMaskHeightRef = useRef(0);
  const strokeLastPxRef = useRef<{ x: number; y: number } | null>(null);
  const strokePendingUvRef = useRef<{ x: number; y: number } | null>(null);
  const strokeRafRef = useRef(0);
  const strokeMaskIdRef = useRef<string | null>(null);
  const strokeComponentIdRef = useRef<string | null>(null);
  const strokeStartRef = useRef<HistoryEntry | null>(null);
  const shapeStartUvRef = useRef<{ x: number; y: number } | null>(null);
  const shapeGestureRef = useRef<'create' | 'transform'>('create');
  const settingsRef = useRef(history.present.settings);
  const settings = draftSettings ?? history.present.settings;
  const committedSettingsRef = useRef(history.present.settings);
  const draftSettingsRef = useRef(draftSettings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    committedSettingsRef.current = history.present.settings;
  }, [history.present.settings]);
  useEffect(() => {
    draftSettingsRef.current = draftSettings;
  }, [draftSettings]);
  useEffect(() => {
    const retouch = settings.retouch;
    if (!retouch) {
      setRetouchToolState((current) =>
        current.workingWidth === 0 && current.workingHeight === 0
          ? current
          : { ...current, workingWidth: 0, workingHeight: 0, sourceUv: null }
      );
      return;
    }
    setRetouchToolState((current) =>
      current.workingWidth === retouch.width && current.workingHeight === retouch.height
        ? current
        : {
            ...current,
            workingWidth: retouch.width,
            workingHeight: retouch.height,
            medianRadius: retouch.medianRadius,
          }
    );
  }, [settings.retouch]);
  const activeMask = settings.masks.find((mask) => mask.id === activeMaskId) ?? null;
  const activeComponent = activeMask?.components.find((component) => component.id === activeComponentId) ?? null;

  if (activeMaskId !== null && !activeMask) {
    setActiveMaskIdState(null);
    setActiveComponentIdState(null);
    setPaintOriginUv(null);
    setTipUv(null);
  } else if (activeMaskId === null && activeComponentId !== null) {
    setActiveComponentIdState(null);
    setPaintOriginUv(null);
    setTipUv(null);
  } else if (activeMask && activeComponentId !== null && !activeComponent) {
    const nextComponentId = activeMask.components[0]?.id ?? null;
    setActiveComponentIdState(nextComponentId);
    syncMaskGuides(activeMaskId, nextComponentId);
  }

  const originalFilename = sourceFilename(source);
  const loadKey = sourceKey(source);

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const { signal } = abortController;

    type LoadedSource =
      | { readonly kind: 'raster'; readonly bitmap: ImageBitmap }
      | {
          readonly kind: 'raw';
          readonly image: FloatImage;
          /**
           * Present when `image` is a half-resolution proxy. Resolves the
           * full-resolution decode, which is far slower but only needed to
           * export at native size.
           */
          readonly upgrade?: () => Promise<FloatImage>;
          readonly afterReady?: () => Promise<void>;
        };

    async function loadLocal(file: File): Promise<LoadedSource> {
      const key = `local:${file.name}:${file.size}:${file.lastModified}`;
      const isRaw = isRawFilename(file.name);
      const cached = await loadLocalSourceCache(key);
      if (cached) {
        if (cached.kind === 'raw' && isRaw) {
          return {
            ...cached,
            upgrade: async () => decodeRawBytesToFloat(await file.arrayBuffer()),
          };
        }
        return cached;
      }

      if (isRaw) {
        const bytes = await file.arrayBuffer();
        await yieldToMain();
        const proxy = await decodeRawBytesToFloat(bytes, { halfSize: true });
        await yieldToMain();
        const entry = { kind: 'raw' as const, image: proxy };
        putLocalSourceCache(key, entry);
        void savePersistedLocalSourceCache(key, entry);
        return { ...entry, upgrade: () => decodeRawBytesToFloat(bytes) };
      }

      const bitmap = await decodeRasterBitmap(file);
      await yieldToMain();
      putLocalSourceCache(key, { kind: 'raster', bitmap });
      void savePersistedLocalSourceCache(key, { kind: 'raster', bitmap });
      return { kind: 'raster', bitmap: await createImageBitmap(bitmap) };
    }

    async function loadRemote(photoId: string, remoteFilename?: string): Promise<LoadedSource> {
      const metaResponse = await fetch(`/api/admin/photos/${photoId}/meta`, { cache: 'no-store', signal });
      const meta = metaResponse.ok
        ? ((await metaResponse.json()) as { sourceKind?: string; hasFloatCache?: boolean; filename?: string | null })
        : { sourceKind: 'raster', hasFloatCache: false, filename: remoteFilename };

      const filenameHint = meta.filename ?? remoteFilename ?? '';
      const isRaw = meta.sourceKind === 'raw' || isRawFilename(filenameHint);

      async function fetchRawBytes(): Promise<ArrayBuffer> {
        const response = await fetch(`/api/admin/photos/${photoId}/source`, { cache: 'no-store', signal });
        if (!response.ok) throw new Error('Failed to load photo source');
        return response.arrayBuffer();
      }

      if (isRaw) {
        if (meta.hasFloatCache) {
          const cacheResponse = await fetch(`/api/admin/photos/${photoId}/float-cache`, {
            cache: 'no-store',
            signal,
          });
          if (cacheResponse.ok) {
            const floatImage = await decodeFloatImageCacheAsync(await cacheResponse.arrayBuffer());
            // Cached float images are full-resolution; no upgrade needed.
            if (floatImage) return { kind: 'raw', image: floatImage };
          }
        }

        const bytes = await fetchRawBytes();
        await yieldToMain();
        const proxy = await decodeRawBytesToFloat(bytes, { halfSize: true });
        await yieldToMain();

        return {
          kind: 'raw',
          image: proxy,
          upgrade: async () => {
            const full = await decodeRawBytesToFloat(bytes);
            void fetch(`/api/admin/photos/${photoId}/meta`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: encodeFloatImageCache(full),
              signal,
            });
            return full;
          },
          afterReady: async () => {
            if (meta.hasFloatCache) return;
            const previewBlob = await floatImageToJpegBlob(proxy);
            void fetch(`/api/admin/photos/${photoId}/meta`, {
              method: 'PUT',
              headers: { 'Content-Type': 'image/jpeg' },
              body: previewBlob,
              signal,
            });
          },
        };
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
        .then(async (loaded) => {
          if (cancelled) {
            if (loaded.kind === 'raster') loaded.bitmap.close();
            return;
          }

          sourceSizeRef.current =
            loaded.kind === 'raster'
              ? { width: loaded.bitmap.width, height: loaded.bitmap.height }
              : { width: loaded.image.width, height: loaded.image.height };

          await yieldToMain();
          previewRendererRef.current?.destroy();
          previewRendererRef.current = null;
          releasePreviewSource();

          if (previewCanvasRef.current) {
            const renderer = new PhotoEditorRenderer(previewCanvasRef.current);
            if (loaded.kind === 'raster') {
              const retained = await createImageBitmap(loaded.bitmap);
              renderer.loadImage(loaded.bitmap, loaded.bitmap.width, loaded.bitmap.height);
              loaded.bitmap.close();
              previewSourceRef.current = { kind: 'raster', bitmap: retained };
              sourceSizeRef.current = { width: retained.width, height: retained.height };
            } else {
              await renderer.loadFloatImageAsync(
                loaded.image.data,
                loaded.image.width,
                loaded.image.height,
                yieldToMain
              );
              previewSourceRef.current = {
                kind: 'float',
                data: loaded.image.data,
                width: loaded.image.width,
                height: loaded.image.height,
              };
            }
            previewRendererRef.current = renderer;
          } else if (loaded.kind === 'raster') {
            loaded.bitmap.close();
          }

          await yieldToMain();
          if (cancelled) return;

          let restoredHistory = createInitialEditorHistory();
          let restoredMaskId: string | null = null;
          let restoredSnapshots: PhotoEditSnapshot[] = [];

          if (source.kind === 'remote') {
            const remoteEdit = await getPhotoEditAction(source.photoId).catch(() => null);
            if (cancelled) return;
            if (remoteEdit) {
              restoredHistory = remoteEdit.history;
              restoredSnapshots = [...remoteEdit.snapshots];
              restoredMaskId = null;
            } else {
              const draft = loadEditorDraft(loadKey);
              if (draft) {
                restoredHistory = draft.history;
                restoredMaskId = resolveActiveMaskId(draft.activeMaskId, draft.history);
              }
            }
          } else {
            const draft = loadEditorDraft(loadKey);
            if (draft) {
              restoredHistory = draft.history;
              restoredMaskId = resolveActiveMaskId(draft.activeMaskId, draft.history);
            }
          }

          if (cancelled) return;

          startTransition(() => {
            setDraftSettings(null);
            setHistory(restoredHistory);
            setSnapshots(restoredSnapshots);
            const restoredMask = restoredHistory.present.settings.masks.find((mask) => mask.id === restoredMaskId);
            setActiveMaskIdState(restoredMaskId);
            setActiveComponentIdState(restoredMask?.components[0]?.id ?? null);
            setPendingNewComponent(false);
            setAiMaskError(null);
            setLoadState('ready');
          });

          void (async () => {
            await yieldToMain();
            if (cancelled) return;
            try {
              const previewSource = previewSourceRef.current;
              if (!previewSource) return;
              const segmentationBitmap = await buildSegmentationBitmap(
                previewSource.kind === 'raster'
                  ? { kind: 'raster', bitmap: previewSource.bitmap }
                  : {
                      kind: 'raw',
                      image: {
                        data: previewSource.data,
                        width: previewSource.width,
                        height: previewSource.height,
                      },
                    }
              );
              if (cancelled) {
                segmentationBitmap.close();
                return;
              }
              segmentationBitmapRef.current?.close();
              segmentationBitmapRef.current = segmentationBitmap;
              maskSourceRgbaRef.current = null;
            } catch {
              // AI masks stay unavailable until a later rebuild.
            }
            if (loaded.kind === 'raw' && loaded.afterReady) {
              await loaded.afterReady().catch(() => {
                // Preview meta upload is best-effort.
              });
            }
          })();

          // Kick off full-resolution demosaic in the background. Preview stays on
          // the half-size proxy until this lands; export awaits the same promise.
          if (loaded.kind === 'raw' && loaded.upgrade) {
            const upgradePromise = loaded.upgrade();
            fullResUpgradeRef.current = upgradePromise;
            fullResAppliedRef.current = false;
            void upgradePromise
              .then(async (full) => {
                if (cancelled) return;
                previewSourceRef.current = {
                  kind: 'float',
                  data: full.data,
                  width: full.width,
                  height: full.height,
                };
                sourceSizeRef.current = { width: full.width, height: full.height };
                fullResAppliedRef.current = true;
                const renderer = previewRendererRef.current;
                if (!renderer || renderer.isContextLost()) {
                  recoverPreviewGpu();
                  return;
                }
                await renderer.loadFloatImageAsync(full.data, full.width, full.height, yieldToMain);
                if (cancelled) return;
                startTransition(() => {
                  setPreviewLayoutTick((tick) => tick + 1);
                });
              })
              .catch(() => {
                // Keep the proxy; export will surface the error if it still needs full-res.
              });
          } else {
            fullResUpgradeRef.current = null;
            fullResAppliedRef.current = true;
          }
        })
        .catch((error: unknown) => {
          if (cancelled || signal.aborted) return;
          setErrorMessage(getErrorMessage(error, 'Failed to load photo'));
          setLoadState('error');
        });
    }

    void load();

    return () => {
      cancelled = true;
      abortController.abort();
      fullResUpgradeRef.current = null;
      fullResAppliedRef.current = false;
      previewRendererRef.current?.destroy();
      previewRendererRef.current = null;
      releasePreviewSource();
      segmentationBitmapRef.current?.close();
      segmentationBitmapRef.current = null;
      maskSourceRgbaRef.current = null;
    };
    // loadKey uniquely identifies the source; re-run only when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [loadKey]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listPhotoPresetsAction(), listFavoritePresetIdsAction()])
      .then(([presets, favoriteIds]) => {
        if (cancelled) return;
        setCustomPresets(presets);
        setFavoritePresetIds(favoriteIds);
      })
      .catch(() => {
        if (cancelled) return;
        setCustomPresets([]);
        setFavoritePresetIds([]);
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
    if (loadState !== 'ready' || source.kind !== 'remote') return;

    const photoId = source.photoId;
    const timeoutId = window.setTimeout(() => {
      void upsertPhotoEditHistoryAction(photoId, history).catch(() => {
        // ignore transient persistence failures
      });
    }, HISTORY_SAVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [history, loadState, source]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    function onContextLost(event: Event) {
      event.preventDefault();
    }

    function onContextRestored() {
      schedulePreviewGpuResume();
    }

    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      schedulePreviewGpuResume();
    }

    function onPageShow() {
      schedulePreviewGpuResume();
    }

    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      window.clearTimeout(gpuResumeTimerRef.current);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [loadState]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return;

    let lastW = parent.clientWidth;
    let lastH = parent.clientHeight;
    let debounceId = 0;

    const observer = new ResizeObserver(() => {
      const nextW = parent.clientWidth;
      const nextH = parent.clientHeight;
      if (Math.abs(nextW - lastW) < 2 && Math.abs(nextH - lastH) < 2) return;
      window.clearTimeout(debounceId);
      debounceId = window.setTimeout(() => {
        lastW = nextW;
        lastH = nextH;
        setPreviewLayoutTick((tick) => tick + 1);
      }, PREVIEW_RESIZE_DEBOUNCE_MS);
    });
    observer.observe(parent);
    return () => {
      window.clearTimeout(debounceId);
      observer.disconnect();
    };
  }, [loadState]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    let renderer = previewRendererRef.current;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    if (!renderer || renderer.isContextLost()) {
      if (!recoverPreviewGpu()) return;
      renderer = previewRendererRef.current;
    }
    if (!renderer) return;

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
      const activeRenderer = previewRendererRef.current;
      if (!activeRenderer || activeRenderer.isContextLost()) return;
      const maxLongEdge = previewMaxLongEdge(
        canvas,
        sourceSizeRef.current.width,
        sourceSizeRef.current.height,
        activeRenderer.getMaxSafeDimension()
      );
      renderPreview(
        activeRenderer,
        sourceSizeRef.current.width,
        sourceSizeRef.current.height,
        previewSettings,
        maxLongEdge,
        overlay
      );
    });

    return () => cancelAnimationFrame(renderFrameRef.current);
  }, [settings, beforeAfter, loadState, mode, activeMaskId, maskOverlayVisible, previewLayoutTick]);

  function commit(next: PhotoEditSettings, label: string) {
    settingsRef.current = next;
    committedSettingsRef.current = next;
    draftSettingsRef.current = null;
    setDraftSettings(null);
    setHistory((current) => pushHistoryIfChanged(current, createHistoryEntry(label, next), MAX_HISTORY_PAST));
  }

  function commitPreset(next: PhotoEditSettings, label: string) {
    settingsRef.current = next;
    committedSettingsRef.current = next;
    draftSettingsRef.current = null;
    setDraftSettings(null);
    setHistory((current) => {
      const entry = createHistoryEntry(label, next);
      if (isPresetHistoryLabel(current.present.label)) {
        return replacePresentHistory(current, entry);
      }
      return pushHistoryIfChanged(current, entry, MAX_HISTORY_PAST);
    });
  }

  function updateDraft(next: PhotoEditSettings) {
    settingsRef.current = next;
    draftSettingsRef.current = next;
    setDraftSettings(next);
  }

  function setAdjustment(key: AdjustmentKey, value: number, options?: { commit?: boolean }) {
    if (options?.commit) {
      const base = draftSettingsRef.current ?? committedSettingsRef.current;
      const nextSettings = patchAdjustment(base, key, value);
      draftSettingsRef.current = null;
      setDraftSettings(null);
      setHistory((current) =>
        pushHistoryIfChanged(current, createHistoryEntry(ADJUSTMENT_LABELS[key], nextSettings), MAX_HISTORY_PAST)
      );
      return;
    }
    const next = patchAdjustment(draftSettingsRef.current ?? committedSettingsRef.current, key, value);
    draftSettingsRef.current = next;
    setDraftSettings(next);
  }

  function setEffect(key: EffectSliderKey, value: number, options?: { commit?: boolean }) {
    if (options?.commit) {
      const base = draftSettingsRef.current ?? committedSettingsRef.current;
      const nextSettings = patchEffect(base, key, value);
      draftSettingsRef.current = null;
      setDraftSettings(null);
      setHistory((current) =>
        pushHistoryIfChanged(current, createHistoryEntry(EFFECT_LABELS[key], nextSettings), MAX_HISTORY_PAST)
      );
      return;
    }
    const next = patchEffect(draftSettingsRef.current ?? committedSettingsRef.current, key, value);
    draftSettingsRef.current = next;
    setDraftSettings(next);
  }

  function setColorWheel(region: ColorWheelRegion, hue: number, saturation: number, options?: { commit?: boolean }) {
    const next = patchColorWheel(settings, region, hue, saturation);
    if (options?.commit) commit(next, 'Color grading');
    else updateDraft(next);
  }

  function setColorWheelLuminance(region: ColorWheelRegion, value: number, options?: { commit?: boolean }) {
    const next = patchColorWheelLuminance(settings, region, value);
    if (options?.commit) commit(next, 'Color grading');
    else updateDraft(next);
  }

  function setColorGradingGlobal(key: ColorGradingGlobalKey, value: number, options?: { commit?: boolean }) {
    const next = patchColorGradingGlobal(settings, key, value);
    if (options?.commit) commit(next, 'Color grading');
    else updateDraft(next);
  }

  function setHsl(band: HslBand, channel: HslChannel, value: number, options?: { commit?: boolean }) {
    const next = patchHsl(settings, band, channel, value);
    if (options?.commit) commit(next, 'HSL');
    else updateDraft(next);
  }

  function setCurvePoints(channel: CurveChannel, points: readonly CurvePoint[], options?: { commit?: boolean }) {
    const next = patchCurvePoints(settings, channel, points);
    if (options?.commit) commit(next, 'Curves');
    else updateDraft(next);
  }

  function updateMaskLocal(
    updater: (local: LocalAdjustSettings) => LocalAdjustSettings,
    label: string,
    options?: { commit?: boolean }
  ) {
    if (!activeMaskId) return;
    setMaskOverlayVisible(false);
    const next = patchMaskLocal(settings, activeMaskId, updater);
    if (options?.commit) commit(next, label);
    else updateDraft(next);
  }

  function setMaskAdjustment(key: AdjustmentKey, value: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskAdjustment(local, key, value), `Mask ${ADJUSTMENT_LABELS[key]}`, options);
  }

  function setMaskColorWheel(region: ColorWheelRegion, hue: number, saturation: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskColorWheel(local, region, hue, saturation), 'Mask color grading', options);
  }

  function setMaskColorWheelLuminance(region: ColorWheelRegion, value: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskColorWheelLuminance(local, region, value), 'Mask color grading', options);
  }

  function setMaskColorGradingGlobal(key: ColorGradingGlobalKey, value: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskColorGradingGlobal(local, key, value), 'Mask color grading', options);
  }

  function setMaskHsl(band: HslBand, channel: HslChannel, value: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskHsl(local, band, channel, value), 'Mask HSL', options);
  }

  function setMaskCurvePoints(channel: CurveChannel, points: readonly CurvePoint[], options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskCurvePoints(local, channel, points), 'Mask curves', options);
  }

  function setMaskOrtonAmount(value: number, options?: { commit?: boolean }) {
    updateMaskLocal((local) => patchMaskOrtonAmount(local, value), 'Mask Orton', options);
  }

  async function prepareRetouch() {
    const backup = previewSourceRef.current;
    if (!backup || retouchPreparing) return;
    setRetouchPreparing(true);
    try {
      const source =
        backup.kind === 'raster'
          ? { kind: 'raster' as const, bitmap: backup.bitmap }
          : {
              kind: 'float' as const,
              data: backup.data,
              width: backup.width,
              height: backup.height,
            };
      const buffers = await prepareRetouchBuffers(source, retouchToolRef.current.medianRadius);
      retouchBuffersRef.current = buffers;
      const encoded = encodeRetouchBuffers(buffers);
      previewRendererRef.current?.setLiveRetouchLayers(
        buffers.lowFreq,
        buffers.highFreq,
        buffers.width,
        buffers.height
      );
      commit(
        clampSettings({
          ...committedSettingsRef.current,
          retouch: encoded,
        }),
        'Frequency separation'
      );
      previewRendererRef.current?.clearLiveRetouchLayers();
      setRetouchTool({
        sourceUv: null,
        pickSource: true,
        workingWidth: buffers.width,
        workingHeight: buffers.height,
        medianRadius: buffers.medianRadius,
      });
    } finally {
      setRetouchPreparing(false);
    }
  }

  function clearRetouch() {
    retouchBuffersRef.current = null;
    previewRendererRef.current?.clearLiveRetouchLayers();
    setRetouchTool({ sourceUv: null, pickSource: false, workingWidth: 0, workingHeight: 0 });
    commit(
      clampSettings({
        ...committedSettingsRef.current,
        retouch: null,
      }),
      'Clear retouch'
    );
  }

  function setRetouchSource(uvX: number, uvY: number) {
    setRetouchTool({ sourceUv: { x: uvX, y: uvY }, pickSource: false });
  }

  function ensureRetouchBuffers(): RetouchBuffers | null {
    if (retouchBuffersRef.current) return retouchBuffersRef.current;
    const retouch = (draftSettingsRef.current ?? committedSettingsRef.current).retouch;
    if (!retouch) return null;
    const buffers = decodeRetouchBuffers(retouch);
    retouchBuffersRef.current = buffers;
    return buffers;
  }

  function beginRetouchStroke(uvX: number, uvY: number) {
    const buffers = ensureRetouchBuffers();
    const sourceUv = retouchToolRef.current.sourceUv;
    if (!buffers || !sourceUv) return;
    setDraftSettings(null);
    retouchStrokeStartRef.current = history.present;
    const destX = uvX * buffers.width;
    const destY = uvY * buffers.height;
    retouchCloneOffsetRef.current = {
      x: sourceUv.x * buffers.width - destX,
      y: sourceUv.y * buffers.height - destY,
    };
    retouchLastStampRef.current = null;
    stampRetouchClone(uvX, uvY);
  }

  function continueRetouchStroke(uvX: number, uvY: number) {
    stampRetouchClone(uvX, uvY);
  }

  function stampRetouchClone(uvX: number, uvY: number) {
    const buffers = retouchBuffersRef.current;
    const offset = retouchCloneOffsetRef.current;
    if (!buffers || !offset) return;
    const destX = uvX * buffers.width;
    const destY = uvY * buffers.height;
    const last = retouchLastStampRef.current;
    const spacing = Math.max(1, retouchToolRef.current.size * 0.35);
    if (last) {
      const dist = Math.hypot(destX - last.x, destY - last.y);
      if (dist < spacing) return;
    }
    retouchLastStampRef.current = { x: destX, y: destY };
    paintCloneStamp(
      buffers.lowFreq,
      buffers.highFreq,
      buffers.width,
      buffers.height,
      destX,
      destY,
      destX + offset.x,
      destY + offset.y,
      {
        size: retouchToolRef.current.size,
        feather: retouchToolRef.current.feather,
        opacity: retouchToolRef.current.opacity,
        layer: retouchToolRef.current.layer,
      }
    );
    previewRendererRef.current?.setLiveRetouchLayers(
      buffers.lowFreq,
      buffers.highFreq,
      buffers.width,
      buffers.height
    );
    startTransition(() => {
      setPreviewLayoutTick((tick) => tick + 1);
    });
  }

  function endRetouchStroke() {
    const buffers = retouchBuffersRef.current;
    const start = retouchStrokeStartRef.current;
    retouchStrokeStartRef.current = null;
    retouchCloneOffsetRef.current = null;
    retouchLastStampRef.current = null;
    if (!buffers || !start) return;
    const encoded = encodeRetouchBuffers(buffers);
    const nextSettings = clampSettings({
      ...start.settings,
      retouch: encoded,
    });
    setHistory((current) => {
      const past = [...current.past, start];
      return {
        past: past.length > MAX_HISTORY_PAST ? past.slice(past.length - MAX_HISTORY_PAST) : past,
        present: createHistoryEntry('Clone stamp', nextSettings),
        future: [],
      };
    });
    committedSettingsRef.current = nextSettings;
    draftSettingsRef.current = null;
    setDraftSettings(null);
    previewRendererRef.current?.clearLiveRetouchLayers();
  }

  function cancelRetouchStroke() {
    const start = retouchStrokeStartRef.current;
    retouchStrokeStartRef.current = null;
    retouchCloneOffsetRef.current = null;
    retouchLastStampRef.current = null;
    if (!start) {
      previewRendererRef.current?.clearLiveRetouchLayers();
      return;
    }
    if (start.settings.retouch) {
      retouchBuffersRef.current = decodeRetouchBuffers(start.settings.retouch);
    }
    settingsRef.current = start.settings;
    committedSettingsRef.current = start.settings;
    draftSettingsRef.current = null;
    setDraftSettings(null);
    setHistory((current) => ({
      ...current,
      present: start,
    }));
    previewRendererRef.current?.clearLiveRetouchLayers();
  }

  function addMask(): string {
    const dims = maskDimensionsForSource(sourceSizeRef.current.width, sourceSizeRef.current.height);
    const id = createId();
    const priorHasSelection = settings.masks.some((mask) => mask.components.length > 0);
    const combineWithPrevious: MaskCombineMode | undefined =
      settings.masks.length > 0 && priorHasSelection ? (brushRef.current.combineMode ?? 'add') : undefined;
    const mask: EditMask = {
      ...createEmptyMask(id, `Mask ${settings.masks.length + 1}`, dims.width, dims.height),
      ...(combineWithPrevious !== undefined ? { combineWithPrevious } : {}),
    };
    commit({ ...settings, masks: [...settings.masks, mask] }, 'Add mask');
    setActiveMaskIdState(id);
    setActiveComponentIdState(null);
    setPendingNewComponent(false);
    setBrushState((current) => ({ ...current, combineMode: null }));
    setPaintOriginUv(null);
    setTipUv(null);
    return id;
  }

  function deleteMask(maskId: string) {
    const nextMasks = settings.masks.filter((mask) => mask.id !== maskId);
    commit({ ...settings, masks: nextMasks }, 'Delete mask');
    if (activeMaskId === maskId) {
      setActiveMaskIdState(null);
      setActiveComponentIdState(null);
      setPendingNewComponent(false);
      syncMaskGuides(null, null);
    }
  }

  function renameMask(maskId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    commit(
      {
        ...settings,
        masks: settings.masks.map((mask) => (mask.id === maskId ? { ...mask, name: trimmed } : mask)),
      },
      'Rename mask'
    );
  }

  function deleteMaskComponent(maskId: string, componentId: string) {
    const mask = settings.masks.find((item) => item.id === maskId);
    if (!mask) return;
    const nextMask = removeMaskComponent(mask, componentId);
    commit(
      {
        ...settings,
        masks: settings.masks.map((item) => (item.id === maskId ? nextMask : item)),
      },
      'Delete mask component'
    );
    if (activeComponentId === componentId) {
      const nextComponentId = nextMask.components[0]?.id ?? null;
      setActiveComponentIdState(nextComponentId);
      setPendingNewComponent(false);
      syncMaskGuides(maskId, nextComponentId);
    }
  }

  function renameMaskComponent(maskId: string, componentId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const mask = settings.masks.find((item) => item.id === maskId);
    if (!mask) return;
    commit(
      {
        ...settings,
        masks: settings.masks.map((item) =>
          item.id === maskId
            ? {
                ...item,
                components: item.components.map((component) =>
                  component.id === componentId ? { ...component, name: trimmed } : component
                ),
              }
            : item
        ),
      },
      'Rename mask component'
    );
  }

  function setCombineMode(mode: MaskCombineMode | null) {
    setBrushState((current) => ({ ...current, combineMode: mode }));
    setPendingNewComponent(mode !== null);
    if (mode === null || !activeMaskId) return;
    const current = settingsRef.current;
    const maskIndex = current.masks.findIndex((item) => item.id === activeMaskId);
    const mask = maskIndex >= 0 ? current.masks[maskIndex] : null;
    if (!mask || maskIndex <= 0 || mask.components.length > 0) return;
    commit(
      {
        ...current,
        masks: current.masks.map((item) =>
          item.id === activeMaskId ? { ...item, combineWithPrevious: mode } : item
        ),
      },
      'Mask combine mode'
    );
  }

  function applyAiMask(kind: AiMaskKind, maskIdOverride?: string) {
    if (aiMaskInFlightRef.current) return;
    const maskId = maskIdOverride ?? activeMaskId;
    if (!maskId) {
      toast.error('Add or select a mask first');
      return;
    }
    if (kind === 'sky' && typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error('Sky AI mask needs a network connection');
      return;
    }
    const bitmap = segmentationBitmapRef.current;
    if (!bitmap) {
      toast.error('Photo is not ready for AI masks');
      return;
    }

    const currentMask = settingsRef.current.masks.find((item) => item.id === maskId);
    if (!currentMask) {
      toast.error('Mask not found');
      return;
    }
    const combineMode = brushRef.current.combineMode;
    if (currentMask.components.length > 0 && combineMode === null) {
      toast.error('Select Add, Subtract, or Intersect to create a new component');
      return;
    }

    const feather = brushRef.current.feather;

    aiMaskInFlightRef.current = true;
    setAiMaskLoading(true);
    setAiMaskError(null);
    setMaskOverlayVisible(true);

    void runAiMaskJob({
      getSettings: () => settingsRef.current,
      maskId,
      kind,
      combineMode,
      feather,
      bitmap,
    }).then((result) => {
      if ('error' in result) {
        setAiMaskError(result.error);
        toast.error(result.error);
      } else {
        commit(result.settings, AI_MASK_LABELS[kind]);
        setActiveComponentIdState(result.componentId);
        setPendingNewComponent(false);
        setBrushState((current) => ({ ...current, combineMode: null }));
        syncMaskGuides(maskId, result.componentId);
      }
      aiMaskInFlightRef.current = false;
      setAiMaskLoading(false);
    });
  }

  function applyRangeMaskAt(uvX: number, uvY: number, tool: 'colorRange' | 'luminanceRange') {
    if (!activeMaskId) {
      toast.error('Add or select a mask first');
      return;
    }
    const mask = settingsRef.current.masks.find((item) => item.id === activeMaskId);
    if (!mask) {
      toast.error('Mask not found');
      return;
    }
    const source = ensureMaskSourceRgba(mask.width, mask.height);
    if (!source) {
      toast.error('Photo is not ready for range masks');
      return;
    }

    const combineMode = brushRef.current.combineMode;
    const canEditExisting =
      Boolean(activeComponentId) &&
      mask.components.some((component) => component.id === activeComponentId && component.kind === tool);

    if (mask.components.length > 0 && combineMode === null && !canEditExisting) {
      toast.error('Select Add, Subtract, or Intersect to create a new component');
      return;
    }

    const sample = sampleRgbaAtUv(source.data, source.width, source.height, uvX, uvY);
    const forceNew = mask.components.length === 0 || combineMode !== null;
    const existing =
      !forceNew && activeComponentId
        ? mask.components.find((component) => component.id === activeComponentId && component.kind === tool)
        : undefined;
    const softness = Math.min(100, Math.max(0, brushRef.current.feather));

    let nextComponent: MaskComponent;
    if (tool === 'colorRange') {
      const sampled = defaultColorRangeFromSample(sample.r, sample.g, sample.b);
      const colorRange: MaskColorRange = existing?.colorRange
        ? {
            ...existing.colorRange,
            hue: sampled.hue,
            saturation: sampled.saturation,
            luminance: sampled.luminance,
          }
        : { ...sampled, softness };
      const alpha = bakeColorRangeAlpha(source.data, mask.width, mask.height, colorRange);
      if (existing) {
        nextComponent = {
          ...existing,
          colorRange,
          width: mask.width,
          height: mask.height,
          alphaBase64: uint8ToBase64(alpha),
        };
      } else {
        const mode: MaskCombineMode = mask.components.length === 0 ? 'add' : (combineMode ?? 'add');
        nextComponent = createColorRangeComponent(
          createComponentId(),
          nextComponentName(mask.components, 'colorRange'),
          mode,
          mask.width,
          mask.height,
          colorRange,
          uint8ToBase64(alpha)
        );
      }
    } else {
      const sampled = defaultLuminanceRangeFromSample(sample.r, sample.g, sample.b);
      const luminanceRange: MaskLuminanceRange = existing?.luminanceRange
        ? {
            ...existing.luminanceRange,
            min: sampled.min,
            max: sampled.max,
          }
        : { ...sampled, softness };
      const alpha = bakeLuminanceRangeAlpha(source.data, mask.width, mask.height, luminanceRange);
      if (existing) {
        nextComponent = {
          ...existing,
          luminanceRange,
          width: mask.width,
          height: mask.height,
          alphaBase64: uint8ToBase64(alpha),
        };
      } else {
        const mode: MaskCombineMode = mask.components.length === 0 ? 'add' : (combineMode ?? 'add');
        nextComponent = createLuminanceRangeComponent(
          createComponentId(),
          nextComponentName(mask.components, 'luminanceRange'),
          mode,
          mask.width,
          mask.height,
          luminanceRange,
          uint8ToBase64(alpha)
        );
      }
    }

    const nextMask = upsertMaskComponent(mask, nextComponent);
    commit(
      {
        ...settingsRef.current,
        masks: settingsRef.current.masks.map((item) => (item.id === mask.id ? nextMask : item)),
      },
      MASK_TOOL_LABELS[tool]
    );
    setActiveComponentIdState(nextComponent.id);
    setPendingNewComponent(false);
    setBrushState((current) => ({ ...current, combineMode: null, tool }));
    setMaskOverlayVisible(true);
    syncMaskGuides(mask.id, nextComponent.id);
  }

  function rebakeRangeComponent(
    maskId: string,
    componentId: string,
    updater: (component: MaskComponent) => MaskComponent,
    label: string,
    options?: { commit?: boolean }
  ) {
    const mask = settingsRef.current.masks.find((item) => item.id === maskId);
    const component = mask?.components.find((item) => item.id === componentId);
    if (!mask || !component) return;
    const source = ensureMaskSourceRgba(mask.width, mask.height);
    if (!source) {
      toast.error('Photo is not ready for range masks');
      return;
    }

    const patched = updater(component);
    let nextComponent = patched;
    if (patched.kind === 'colorRange' && patched.colorRange) {
      const alpha = bakeColorRangeAlpha(source.data, mask.width, mask.height, patched.colorRange);
      nextComponent = {
        ...patched,
        width: mask.width,
        height: mask.height,
        alphaBase64: uint8ToBase64(alpha),
      };
    } else if (patched.kind === 'luminanceRange' && patched.luminanceRange) {
      const alpha = bakeLuminanceRangeAlpha(source.data, mask.width, mask.height, patched.luminanceRange);
      nextComponent = {
        ...patched,
        width: mask.width,
        height: mask.height,
        alphaBase64: uint8ToBase64(alpha),
      };
    }

    const nextMask = replaceMaskComponent(mask, componentId, () => nextComponent);
    const nextSettings = clampSettings({
      ...settingsRef.current,
      masks: settingsRef.current.masks.map((item) => (item.id === maskId ? nextMask : item)),
    });
    setMaskOverlayVisible(true);
    if (options?.commit) {
      commit(nextSettings, label);
      return;
    }
    updateDraft(nextSettings);
  }

  function setColorRangeParams(
    patch: Partial<MaskColorRange>,
    options?: { commit?: boolean }
  ) {
    if (!activeMaskId || !activeComponentId) return;
    rebakeRangeComponent(
      activeMaskId,
      activeComponentId,
      (component) => {
        if (component.kind !== 'colorRange' || !component.colorRange) return component;
        return {
          ...component,
          colorRange: { ...component.colorRange, ...patch },
        };
      },
      'Color range',
      options
    );
  }

  function setLuminanceRangeParams(
    patch: Partial<MaskLuminanceRange>,
    options?: { commit?: boolean }
  ) {
    if (!activeMaskId || !activeComponentId) return;
    rebakeRangeComponent(
      activeMaskId,
      activeComponentId,
      (component) => {
        if (component.kind !== 'luminanceRange' || !component.luminanceRange) return component;
        return {
          ...component,
          luminanceRange: { ...component.luminanceRange, ...patch },
        };
      },
      'Luminance range',
      options
    );
  }

  function setMaskInvert(maskId: string, invert: boolean) {
    commit(
      {
        ...settings,
        masks: settings.masks.map((mask) => (mask.id === maskId ? { ...mask, invert } : mask)),
      },
      'Invert mask'
    );
  }

  function setMaskAmount(maskId: string, amount: number, options?: { commit?: boolean }) {
    setMaskOverlayVisible(true);
    if (options?.commit) {
      const base = draftSettingsRef.current ?? committedSettingsRef.current;
      const nextSettings = clampSettings({
        ...base,
        masks: base.masks.map((mask) =>
          mask.id === maskId ? { ...mask, amount: Math.min(100, Math.max(0, amount)) } : mask
        ),
      });
      draftSettingsRef.current = null;
      setDraftSettings(null);
      setHistory((current) =>
        pushHistoryIfChanged(current, createHistoryEntry('Mask amount', nextSettings), MAX_HISTORY_PAST)
      );
      return;
    }
    const base = draftSettingsRef.current ?? committedSettingsRef.current;
    const next = clampSettings({
      ...base,
      masks: base.masks.map((mask) =>
        mask.id === maskId ? { ...mask, amount: Math.min(100, Math.max(0, amount)) } : mask
      ),
    });
    draftSettingsRef.current = next;
    setDraftSettings(next);
  }

  function resolveStrokeComponent(
    mask: EditMask,
    tool: 'brush' | 'linear' | 'radial',
    forceNew: boolean
  ): { mask: EditMask; component: MaskComponent; created: boolean } {
    const canEdit =
      !forceNew &&
      activeComponentId &&
      mask.components.some((component) => component.id === activeComponentId && component.kind === tool);

    if (canEdit) {
      const component = mask.components.find((item) => item.id === activeComponentId)!;
      return { mask, component, created: false };
    }

    const mode: MaskCombineMode =
      mask.components.length === 0 ? 'add' : (brushRef.current.combineMode ?? 'add');
    const id = createComponentId();
    const name = nextComponentName(mask.components, tool);
    let component: MaskComponent;
    if (tool === 'brush') {
      component = createBrushComponent(id, name, mode, mask.width, mask.height);
    } else if (tool === 'linear') {
      component = createLinearComponent(id, name, mode, {
        originX: mask.width * 0.5,
        originY: mask.height * 0.5,
        dirX: 0,
        dirY: mask.height * 0.25,
        feather: brushRef.current.feather,
      });
    } else {
      component = createRadialComponent(id, name, mode, {
        cx: mask.width * 0.5,
        cy: mask.height * 0.5,
        radius: Math.min(mask.width, mask.height) * 0.25,
        feather: brushRef.current.feather,
      });
    }
    const nextMask = upsertMaskComponent(mask, component);
    return { mask: nextMask, component, created: true };
  }

  function applyShapeAt(uvX: number, uvY: number) {
    const maskId = strokeMaskIdRef.current;
    const componentId = strokeComponentIdRef.current;
    const startUv = shapeStartUvRef.current;
    if (!maskId || !componentId || !startUv) return;
    const tool = brushRef.current.tool;
    const feather = brushRef.current.feather;
    const gesture = shapeGestureRef.current;
    if (tool !== 'linear' && tool !== 'radial') return;

    const currentMask = settingsRef.current.masks.find((item) => item.id === maskId);
    if (!currentMask) return;

    const x0 = startUv.x * currentMask.width;
    const y0 = startUv.y * currentMask.height;
    const x1 = uvX * currentMask.width;
    const y1 = uvY * currentMask.height;
    const existing = currentMask.components.find((c) => c.id === componentId);

    let syncedLinearFeather: number | null = null;
    let nextComponent: MaskComponent;

    if (tool === 'linear') {
      const dirX = x1 - x0;
      const dirY = y1 - y0;
      const dragLen = Math.hypot(dirX, dirY);
      const diagonal = Math.hypot(currentMask.width, currentMask.height) || 1;
      const featherFromDrag = (dragLen / diagonal) * 100;
      const linearFeather = gesture === 'create' ? featherFromDrag : feather;
      if (gesture === 'create') syncedLinearFeather = linearFeather;
      nextComponent = {
        id: componentId,
        name: existing?.name ?? 'Linear',
        kind: 'linear',
        mode: existing?.mode ?? 'add',
        invert: existing?.invert ?? false,
        linear: { originX: x0, originY: y0, dirX, dirY, feather: linearFeather },
      };
    } else {
      const radius = Math.hypot(x1 - x0, y1 - y0);
      nextComponent = {
        id: componentId,
        name: existing?.name ?? 'Radial',
        kind: 'radial',
        mode: existing?.mode ?? 'add',
        invert: existing?.invert ?? false,
        radial: { cx: x0, cy: y0, radius, feather },
      };
    }

    setHistory((current) => {
      const mask = current.present.settings.masks.find((item) => item.id === maskId);
      if (!mask) return current;
      const nextMask = upsertMaskComponent(mask, nextComponent);
      const nextSettings = clampSettings({
        ...current.present.settings,
        masks: current.present.settings.masks.map((item) => (item.id === maskId ? nextMask : item)),
      });
      return { ...current, present: withPresentSettings(current.present, nextSettings) };
    });

    if (syncedLinearFeather !== null) {
      const nextFeather = syncedLinearFeather;
      setBrushState((brushState) =>
        brushState.tool === 'linear' ? { ...brushState, feather: nextFeather } : brushState
      );
    }
  }

  function scheduleLiveMaskPreview(maskId: string) {
    const renderer = previewRendererRef.current;
    const canvas = previewCanvasRef.current;
    const composed = strokeComposedRef.current;
    const width = strokeMaskWidthRef.current;
    const height = strokeMaskHeightRef.current;
    if (!renderer || !canvas || !composed || width <= 0 || height <= 0) return;

    renderer.setLiveMaskAlpha(maskId, composed, width, height);

    cancelAnimationFrame(renderFrameRef.current);
    renderFrameRef.current = requestAnimationFrame(() => {
      const previewSettings = !beforeAfter
        ? settingsRef.current
        : clampSettings({
            ...createDefaultSettings(settingsRef.current.effects.grainSeed),
            crop: settingsRef.current.crop,
          });
      const overlay =
        !beforeAfter && mode === 'masks' && maskOverlayVisible ? { maskId } : null;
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
  }

  function initBrushStrokeBuffers(mask: EditMask, component: MaskComponent, brushAlpha: Uint8Array) {
    const index = mask.components.findIndex((item) => item.id === component.id);
    const beforeComponents = index >= 0 ? mask.components.slice(0, index) : mask.components;
    const afterComponents = index >= 0 ? mask.components.slice(index + 1) : [];
    strokeBeforeRef.current = composeMaskAlpha(beforeComponents, mask.width, mask.height);
    strokeAfterLayersRef.current = afterComponents.map((item) => ({
      alpha: rasterizeComponent(item, mask.width, mask.height),
      mode: item.mode,
    }));
    strokeBrushModeRef.current = index <= 0 ? 'add' : component.mode;
    strokeBrushInvertRef.current = component.invert;
    strokeMaskWidthRef.current = mask.width;
    strokeMaskHeightRef.current = mask.height;
    strokeAlphaRef.current = brushAlpha;
    strokeComposedRef.current = new Uint8Array(mask.width * mask.height);
    rebuildComposedBrushRegion(
      strokeComposedRef.current,
      strokeBeforeRef.current,
      brushAlpha,
      strokeBrushModeRef.current,
      strokeBrushInvertRef.current,
      strokeAfterLayersRef.current,
      mask.width,
      0,
      mask.width - 1,
      0,
      mask.height - 1
    );
  }

  function clearBrushStrokeBuffers() {
    const maskId = strokeMaskIdRef.current;
    if (maskId) previewRendererRef.current?.clearLiveMaskAlpha(maskId);
    strokeAlphaRef.current = null;
    strokeComposedRef.current = null;
    strokeBeforeRef.current = null;
    strokeAfterLayersRef.current = [];
    strokeLastPxRef.current = null;
    strokePendingUvRef.current = null;
    if (strokeRafRef.current) {
      cancelAnimationFrame(strokeRafRef.current);
      strokeRafRef.current = 0;
    }
  }

  function applyBrushStampAtPx(cx: number, cy: number): boolean {
    const alpha = strokeAlphaRef.current;
    const composed = strokeComposedRef.current;
    const before = strokeBeforeRef.current;
    const width = strokeMaskWidthRef.current;
    const height = strokeMaskHeightRef.current;
    if (!alpha || !composed || !before || width <= 0 || height <= 0) return false;

    const brushState = brushRef.current;
    const radius = (brushState.size / 100) * Math.min(width, height) * 0.25;
    const bounds = paintBrushStamp(alpha, width, height, cx, cy, {
      size: radius * 2,
      feather: brushState.feather,
      flow: brushState.flow,
      erase: brushState.erase,
    });
    if (!bounds) return false;

    rebuildComposedBrushRegion(
      composed,
      before,
      alpha,
      strokeBrushModeRef.current,
      strokeBrushInvertRef.current,
      strokeAfterLayersRef.current,
      width,
      bounds.minX,
      bounds.maxX,
      bounds.minY,
      bounds.maxY
    );
    return true;
  }

  function applyBrushStrokeTo(uvX: number, uvY: number) {
    const maskId = strokeMaskIdRef.current;
    const width = strokeMaskWidthRef.current;
    const height = strokeMaskHeightRef.current;
    if (!maskId || width <= 0 || height <= 0) return;

    const x1 = uvX * width;
    const y1 = uvY * height;
    const last = strokeLastPxRef.current;
    let painted = false;

    if (!last) {
      painted = applyBrushStampAtPx(x1, y1);
      strokeLastPxRef.current = { x: x1, y: y1 };
      if (painted) scheduleLiveMaskPreview(maskId);
      return;
    }

    const brushState = brushRef.current;
    const radius = (brushState.size / 100) * Math.min(width, height) * 0.25;
    const spacing = Math.max(0.5, radius * 0.35);
    const dist = Math.hypot(x1 - last.x, y1 - last.y);
    const steps = Math.max(1, Math.ceil(dist / spacing));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (applyBrushStampAtPx(last.x + (x1 - last.x) * t, last.y + (y1 - last.y) * t)) {
        painted = true;
      }
    }
    strokeLastPxRef.current = { x: x1, y: y1 };
    if (painted) scheduleLiveMaskPreview(maskId);
  }

  function queueBrushStroke(uvX: number, uvY: number) {
    strokePendingUvRef.current = { x: uvX, y: uvY };
    if (strokeRafRef.current) return;
    strokeRafRef.current = requestAnimationFrame(() => {
      strokeRafRef.current = 0;
      const pending = strokePendingUvRef.current;
      strokePendingUvRef.current = null;
      if (pending) applyBrushStrokeTo(pending.x, pending.y);
    });
  }

  function beginMaskStroke(uvX: number, uvY: number) {
    const tool = brushRef.current.tool;
    if (tool === 'colorRange' || tool === 'luminanceRange') {
      clearBrushStrokeBuffers();
      strokeMaskIdRef.current = null;
      strokeComponentIdRef.current = null;
      strokeStartRef.current = null;
      applyRangeMaskAt(uvX, uvY, tool);
      return;
    }

    const mask = settings.masks.find((item) => item.id === activeMaskId);
    if (!mask) return;
    setMaskOverlayVisible(true);
    setDraftSettings(null);
    strokeStartRef.current = history.present;
    shapeStartUvRef.current = { x: uvX, y: uvY };
    shapeGestureRef.current = 'create';

    const combineMode = brushRef.current.combineMode;
    const canEditExisting =
      Boolean(activeComponentId) &&
      mask.components.some((component) => component.id === activeComponentId && component.kind === tool);

    if (mask.components.length > 0 && combineMode === null && !canEditExisting) {
      toast.error('Select Add, Subtract, or Intersect to create a new component');
      return;
    }

    const forceNew = mask.components.length === 0 || combineMode !== null;
    const shapeTool = tool as 'brush' | 'linear' | 'radial';
    const resolved = resolveStrokeComponent(mask, shapeTool, forceNew);
    setPendingNewComponent(false);

    if (resolved.created) {
      setBrushState((current) => ({ ...current, combineMode: null }));
      setHistory((current) => ({
        ...current,
        present: withPresentSettings(
          current.present,
          clampSettings({
            ...current.present.settings,
            masks: current.present.settings.masks.map((item) => (item.id === mask.id ? resolved.mask : item)),
          })
        ),
      }));
    }

    strokeMaskIdRef.current = mask.id;
    strokeComponentIdRef.current = resolved.component.id;
    setActiveComponentIdState(resolved.component.id);

    if (tool === 'brush') {
      const brushAlpha =
        typeof resolved.component.alphaBase64 === 'string'
          ? base64ToUint8(resolved.component.alphaBase64)
          : new Uint8Array(mask.width * mask.height);
      initBrushStrokeBuffers(resolved.mask, resolved.component, brushAlpha);
      applyBrushStrokeTo(uvX, uvY);
      return;
    }

    clearBrushStrokeBuffers();
    strokeAlphaRef.current = null;
    applyShapeAt(uvX, uvY);
  }

  function beginMaskShapeMove(originX: number, originY: number, tipX: number, tipY: number) {
    const mask = settings.masks.find((item) => item.id === activeMaskId);
    const component = mask?.components.find((item) => item.id === activeComponentId);
    if (
      !mask ||
      !component ||
      (brushRef.current.tool !== 'linear' && brushRef.current.tool !== 'radial') ||
      component.kind !== brushRef.current.tool
    ) {
      return;
    }
    setMaskOverlayVisible(true);
    strokeMaskIdRef.current = mask.id;
    strokeComponentIdRef.current = component.id;
    setDraftSettings(null);
    strokeStartRef.current = history.present;
    shapeStartUvRef.current = { x: originX, y: originY };
    shapeGestureRef.current = 'transform';
    clearBrushStrokeBuffers();
    strokeAlphaRef.current = null;
    applyShapeAt(tipX, tipY);
  }

  function continueMaskStroke(uvX: number, uvY: number) {
    if (brushRef.current.tool === 'colorRange' || brushRef.current.tool === 'luminanceRange') return;
    if (brushRef.current.tool === 'brush') {
      queueBrushStroke(uvX, uvY);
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
    const componentId = strokeComponentIdRef.current;
    const start = strokeStartRef.current;
    const alpha = strokeAlphaRef.current;
    const composed = strokeComposedRef.current;
    const width = strokeMaskWidthRef.current;
    const height = strokeMaskHeightRef.current;
    const pending = strokePendingUvRef.current;

    if (strokeRafRef.current) {
      cancelAnimationFrame(strokeRafRef.current);
      strokeRafRef.current = 0;
    }
    if (pending && alpha) {
      strokePendingUvRef.current = null;
      applyBrushStrokeTo(pending.x, pending.y);
    }

    if (maskId && componentId && start && alpha && composed && width > 0 && height > 0) {
      const componentAlpha = uint8ToBase64(alpha);
      const composedAlpha = uint8ToBase64(composed);
      previewRendererRef.current?.clearLiveMaskAlpha(maskId);
      setHistory((current) => {
        const mask = current.present.settings.masks.find((item) => item.id === maskId);
        const past = [...current.past, start];
        if (!mask) {
          return {
            past: past.length > MAX_HISTORY_PAST ? past.slice(past.length - MAX_HISTORY_PAST) : past,
            present: current.present,
            future: [],
          };
        }
        const nextMask: EditMask = {
          ...mask,
          alphaBase64: composedAlpha,
          components: mask.components.map((component) =>
            component.id === componentId
              ? {
                  ...component,
                  kind: 'brush' as const,
                  width,
                  height,
                  alphaBase64: componentAlpha,
                }
              : component
          ),
        };
        return {
          past: past.length > MAX_HISTORY_PAST ? past.slice(past.length - MAX_HISTORY_PAST) : past,
          present: createHistoryEntry(
            'Brush',
            clampSettings({
              ...current.present.settings,
              masks: current.present.settings.masks.map((item) => (item.id === maskId ? nextMask : item)),
            })
          ),
          future: [],
        };
      });
    } else if (maskId && start) {
      const tool = brushRef.current.tool;
      const label = MASK_TOOL_LABELS[tool] ?? 'Mask';
      setHistory((current) => {
        const past = [...current.past, start];
        return {
          past: past.length > MAX_HISTORY_PAST ? past.slice(past.length - MAX_HISTORY_PAST) : past,
          present: createHistoryEntry(label, current.present.settings),
          future: [],
        };
      });
    }

    clearBrushStrokeBuffers();
    strokeMaskIdRef.current = null;
    strokeComponentIdRef.current = null;
    strokeStartRef.current = null;
    shapeStartUvRef.current = null;
  }

  function cancelMaskStroke() {
    const start = strokeStartRef.current;

    if (strokeRafRef.current) {
      cancelAnimationFrame(strokeRafRef.current);
      strokeRafRef.current = 0;
    }
    strokePendingUvRef.current = null;
    clearBrushStrokeBuffers();

    if (start) {
      settingsRef.current = start.settings;
      committedSettingsRef.current = start.settings;
      draftSettingsRef.current = null;
      setDraftSettings(null);
      setHistory((current) => ({
        ...current,
        present: start,
      }));
    }

    strokeMaskIdRef.current = null;
    strokeComponentIdRef.current = null;
    strokeStartRef.current = null;
    shapeStartUvRef.current = null;
  }

  function applyBuiltInPreset(presetId: string) {
    const preset = findBuiltInPreset(presetId);
    if (!preset) return;
    commitPreset(applyPresetSettings(settings, preset.settings), `Preset: ${preset.name}`);
  }

  function applyCustomPreset(preset: CustomPreset) {
    commitPreset(applyPresetSettings(settings, preset.settings), `Preset: ${preset.name}`);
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

  async function toggleFavoritePreset(id: string) {
    const next = await toggleFavoritePresetAction(id);
    setFavoritePresetIds(next);
    return next;
  }

  function undo() {
    const draft = draftSettingsRef.current;
    draftSettingsRef.current = null;
    setDraftSettings(null);
    if (
      draft !== null &&
      serializePhotoEditSettings(draft) !== serializePhotoEditSettings(committedSettingsRef.current)
    ) {
      return;
    }
    retouchBuffersRef.current = null;
    previewRendererRef.current?.clearLiveRetouchLayers();
    setHistory((current) => {
      const next = undoHistory(current);
      return {
        ...next,
        present: withPresentSettings(next.present, next.present.settings),
      };
    });
  }

  function redo() {
    draftSettingsRef.current = null;
    setDraftSettings(null);
    retouchBuffersRef.current = null;
    previewRendererRef.current?.clearLiveRetouchLayers();
    setHistory((current) => {
      const next = redoHistory(current);
      return {
        ...next,
        present: withPresentSettings(next.present, next.present.settings),
      };
    });
  }

  function jumpToHistory(index: number) {
    draftSettingsRef.current = null;
    setDraftSettings(null);
    retouchBuffersRef.current = null;
    previewRendererRef.current?.clearLiveRetouchLayers();
    setHistory((current) => {
      const next = jumpToHistoryIndex(current, index);
      return {
        ...next,
        present: withPresentSettings(next.present, next.present.settings),
      };
    });
  }

  function resetAll() {
    draftSettingsRef.current = null;
    setDraftSettings(null);
    const next = createDefaultSettings(settings.effects.grainSeed);
    setHistory(createInitialEditorHistory(next));
    setActiveMaskIdState(null);
    setActiveComponentIdState(null);
    setPendingNewComponent(false);
    setPaintOriginUv(null);
    setTipUv(null);
    clearEditorDraft(loadKey);
  }

  async function createSnapshot(name: string) {
    const trimmed = name.trim() || `Snapshot ${snapshots.length + 1}`;
    if (source.kind === 'remote') {
      const created = await createPhotoEditSnapshotAction(source.photoId, trimmed, settings);
      setSnapshots((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      return created;
    }
    const local: PhotoEditSnapshot = {
      id: `local_snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      photoId: 'local',
      name: trimmed,
      settings: clampSettings(settings),
      createdAt: new Date().toISOString(),
    };
    setSnapshots((prev) => [local, ...prev]);
    return local;
  }

  async function renameSnapshot(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Snapshot name is required');
    if (source.kind === 'remote') {
      const updated = await renamePhotoEditSnapshotAction(id, trimmed);
      setSnapshots((prev) => prev.map((item) => (item.id === id ? updated : item)));
      return updated;
    }
    let updated: PhotoEditSnapshot | null = null;
    setSnapshots((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        updated = { ...item, name: trimmed };
        return updated;
      })
    );
    if (!updated) throw new Error('Snapshot not found');
    return updated;
  }

  async function deleteSnapshot(id: string) {
    if (source.kind === 'remote') {
      await deletePhotoEditSnapshotAction(id);
    }
    setSnapshots((prev) => prev.filter((item) => item.id !== id));
  }

  function restoreSnapshot(snapshot: PhotoEditSnapshot) {
    commit(snapshot.settings, `Snapshot: ${snapshot.name}`);
  }

  const historyEntries = chronologicalEntries(history);
  const activeHistoryIndex = history.past.length;
  const hasOpenDraft =
    draftSettings !== null &&
    serializePhotoEditSettings(draftSettings) !== serializePhotoEditSettings(history.present.settings);
  const isDirty = history.past.length > 0 || hasOpenDraft;
  const canUndo = history.past.length > 0 || hasOpenDraft;
  const canRedo = history.future.length > 0 && !hasOpenDraft;

  const outputExtension = 'jpg';
  const isLocal = source.kind === 'local';
  const defaultGalleryId = source.kind === 'remote' ? source.galleryId : undefined;
  const [saveFilename, setSaveFilename] = useState(() => defaultEditFilename(originalFilename, outputExtension));
  const [filenameBasis, setFilenameBasis] = useState(originalFilename);
  if (originalFilename !== filenameBasis) {
    setFilenameBasis(originalFilename);
    setSaveFilename(defaultEditFilename(originalFilename, outputExtension));
  }

  async function ensureFullResolutionSource() {
    if (fullResAppliedRef.current) return;
    const upgrade = fullResUpgradeRef.current;
    if (!upgrade) return;
    const full = await upgrade;
    previewSourceRef.current = {
      kind: 'float',
      data: full.data,
      width: full.width,
      height: full.height,
    };
    sourceSizeRef.current = { width: full.width, height: full.height };
    fullResAppliedRef.current = true;
    let renderer = previewRendererRef.current;
    if (!renderer || renderer.isContextLost()) {
      recoverPreviewGpu();
      renderer = previewRendererRef.current;
    }
    if (!renderer) throw new Error('Editor is not ready');
    renderer.loadFloatImage(full.data, full.width, full.height);
    setPreviewLayoutTick((tick) => tick + 1);
  }

  async function exportBlob() {
    let renderer = previewRendererRef.current;
    if (!renderer || renderer.isContextLost()) {
      recoverPreviewGpu();
      renderer = previewRendererRef.current;
    }
    if (!renderer) throw new Error('Editor is not ready');
    await ensureFullResolutionSource();
    renderer = previewRendererRef.current;
    if (!renderer || renderer.isContextLost()) {
      recoverPreviewGpu();
      renderer = previewRendererRef.current;
    }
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
    activeComponentId,
    setActiveComponentId,
    activeComponent,
    brush,
    setBrush,
    setCombineMode,
    applyAiMask,
    setColorRangeParams,
    setLuminanceRangeParams,
    aiMaskLoading,
    aiMaskError,
    paintOriginUv,
    setPaintOriginUv,
    tipUv,
    setTipUv,
    maskOverlayVisible,
    addMask,
    deleteMask,
    renameMask,
    deleteMaskComponent,
    renameMaskComponent,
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
    cancelMaskStroke,
    retouchTool,
    setRetouchTool,
    retouchPreparing,
    prepareRetouch,
    clearRetouch,
    setRetouchSource,
    beginRetouchStroke,
    continueRetouchStroke,
    endRetouchStroke,
    cancelRetouchStroke,
    builtInPresets: BUILT_IN_PRESETS,
    customPresets,
    favoritePresetIds,
    applyBuiltInPreset,
    applyCustomPreset,
    saveCurrentAsPreset,
    renamePreset,
    overwritePreset,
    toggleFavoritePreset,
    undo,
    redo,
    jumpToHistory,
    historyEntries,
    activeHistoryIndex,
    snapshots,
    createSnapshot,
    renameSnapshot,
    deleteSnapshot,
    restoreSnapshot,
    canUndo,
    canRedo,
    resetAll,
    isDirty,
    isSaving,
    isLocal,
    defaultGalleryId,
    download,
    saveToGallery,
    displayFilename: originalFilename ?? 'Photo',
    saveFilename,
    setSaveFilename,
    outputExtension,
    editorSessionId: loadKey,
  };
}
