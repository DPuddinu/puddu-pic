'use client';

import { useEffect, useRef } from 'react';
import 'cropperjs';
import type { CropAspect } from '@/lib/photo-editor/types';
import { effectiveAspectRatio, maxInscribedRect } from '@/lib/photo-editor/gl/geometry';

interface CropperSelectionElement extends HTMLElement {
  x: number;
  y: number;
  width: number;
  height: number;
  aspectRatio: number;
  $change: (
    x: number,
    y: number,
    width?: number,
    height?: number,
    aspectRatio?: number,
    force?: boolean
  ) => CropperSelectionElement;
}

interface CropperImageElement extends HTMLElement {
  src: string;
  $ready: () => Promise<HTMLImageElement>;
}

export interface CropRectPx {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface SelectionChangeDetail {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const RESIZE_HANDLE_ACTIONS = [
  'n-resize',
  'e-resize',
  's-resize',
  'w-resize',
  'ne-resize',
  'nw-resize',
  'se-resize',
  'sw-resize',
] as const;

function blankImageSrc(width: number, height: number): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`)}`;
}

interface CropOverlayProps {
  readonly snapshotWidth: number;
  readonly snapshotHeight: number;
  readonly rotatedSizeRatio: { readonly width: number; readonly height: number };
  readonly straighten: number;
  readonly aspect: CropAspect;
  readonly constrain: boolean;
  readonly initialRectPx: CropRectPx;
  readonly onRectChange: (rect: CropRectPx) => void;
}

export function CropOverlay({
  snapshotWidth,
  snapshotHeight,
  rotatedSizeRatio,
  straighten,
  aspect,
  constrain,
  initialRectPx,
  onRectChange,
}: CropOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<CropperSelectionElement | null>(null);
  const imageRef = useRef<CropperImageElement | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const latestRef = useRef({
    snapshotWidth,
    snapshotHeight,
    rotatedSizeRatio,
    straighten,
    aspect,
    constrain,
    initialRectPx,
    onRectChange,
  });

  useEffect(() => {
    latestRef.current = {
      snapshotWidth,
      snapshotHeight,
      rotatedSizeRatio,
      straighten,
      aspect,
      constrain,
      initialRectPx,
      onRectChange,
    };
  }, [snapshotWidth, snapshotHeight, rotatedSizeRatio, straighten, aspect, constrain, initialRectPx, onRectChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const canvas = document.createElement('cropper-canvas');
    canvas.setAttribute('background', '');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.background = 'transparent';

    const image = document.createElement('cropper-image') as unknown as CropperImageElement;
    image.src = blankImageSrc(snapshotWidth, snapshotHeight);
    image.setAttribute('alt', '');
    image.style.opacity = '0';
    imageRef.current = image;
    sizeRef.current = { width: snapshotWidth, height: snapshotHeight };

    const shade = document.createElement('cropper-shade');
    shade.setAttribute('hidden', '');

    const selectHandle = document.createElement('cropper-handle');
    selectHandle.setAttribute('action', 'select');
    selectHandle.setAttribute('plain', '');

    const selection = document.createElement('cropper-selection') as unknown as CropperSelectionElement;
    selection.setAttribute('movable', '');
    selection.setAttribute('resizable', '');
    selection.setAttribute('outlined', '');

    const grid = document.createElement('cropper-grid');
    grid.setAttribute('role', 'grid');
    grid.setAttribute('bordered', '');
    grid.setAttribute('covered', '');

    const crosshair = document.createElement('cropper-crosshair');
    crosshair.setAttribute('centered', '');

    selection.append(grid, crosshair);

    const moveHandle = document.createElement('cropper-handle');
    moveHandle.setAttribute('action', 'move');
    moveHandle.setAttribute('theme-color', 'rgba(255, 255, 255, 0.35)');
    selection.append(moveHandle);

    for (const action of RESIZE_HANDLE_ACTIONS) {
      const handle = document.createElement('cropper-handle');
      handle.setAttribute('action', action);
      selection.append(handle);
    }

    canvas.append(image, shade, selectHandle, selection);
    container.innerHTML = '';
    container.append(canvas);
    selectionRef.current = selection;

    let cancelled = false;

    void image
      .$ready()
      .then(() => {
        if (cancelled) return;
        const { initialRectPx: rect } = latestRef.current;
        selection.$change(rect.x, rect.y, rect.width, rect.height, NaN, true);
      })
      .catch(() => {});

    const handleChange = (event: Event) => {
      const detail = (event as CustomEvent<SelectionChangeDetail>).detail;
      if (!detail) return;

      const {
        snapshotWidth: width,
        snapshotHeight: height,
        rotatedSizeRatio: ratio,
        straighten: currentStraighten,
        aspect: currentAspect,
        constrain: currentConstrain,
        onRectChange: reportRectChange,
      } = latestRef.current;

      const aspectRatio = effectiveAspectRatio(currentAspect, width, height, detail.width / Math.max(detail.height, 1));
      const needsWarpConstraint = currentConstrain && currentStraighten !== 0;

      if (needsWarpConstraint) {
        const rotatedWidthPx = ratio.width * width;
        const rotatedHeightPx = ratio.height * height;
        const max = maxInscribedRect(rotatedWidthPx, rotatedHeightPx, currentStraighten, aspectRatio);
        const clampedWidth = Math.min(detail.width, max.width);
        const clampedHeight = clampedWidth / aspectRatio;
        const centeredX = (width - clampedWidth) / 2;
        const centeredY = (height - clampedHeight) / 2;

        if (
          Math.abs(clampedWidth - detail.width) > 0.5 ||
          Math.abs(centeredX - detail.x) > 0.5 ||
          Math.abs(centeredY - detail.y) > 0.5
        ) {
          event.preventDefault();
          selection.$change(centeredX, centeredY, clampedWidth, clampedHeight, aspectRatio, true);
          reportRectChange({ x: centeredX, y: centeredY, width: clampedWidth, height: clampedHeight });
          return;
        }
      }

      reportRectChange(detail);
    };

    selection.addEventListener('change', handleChange);

    return () => {
      cancelled = true;
      selection.removeEventListener('change', handleChange);
      container.innerHTML = '';
      selectionRef.current = null;
      imageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const image = imageRef.current;
    const selection = selectionRef.current;
    if (!image || !selection) return;
    if (sizeRef.current.width === snapshotWidth && sizeRef.current.height === snapshotHeight) return;

    sizeRef.current = { width: snapshotWidth, height: snapshotHeight };
    let cancelled = false;
    image.src = blankImageSrc(snapshotWidth, snapshotHeight);

    void image
      .$ready()
      .then(() => {
        if (cancelled) return;
        const { initialRectPx: rect } = latestRef.current;
        selection.$change(rect.x, rect.y, rect.width, rect.height, NaN, true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [snapshotWidth, snapshotHeight]);

  useEffect(() => {
    const selection = selectionRef.current;
    if (!selection) return;

    const ratio = effectiveAspectRatio(aspect, snapshotWidth, snapshotHeight, selection.width / Math.max(selection.height, 1));
    const needsWarpConstraint = constrain && straighten !== 0;

    if (needsWarpConstraint) {
      const rotatedWidthPx = rotatedSizeRatio.width * snapshotWidth;
      const rotatedHeightPx = rotatedSizeRatio.height * snapshotHeight;
      const max = maxInscribedRect(rotatedWidthPx, rotatedHeightPx, straighten, ratio);
      const x = (snapshotWidth - max.width) / 2;
      const y = (snapshotHeight - max.height) / 2;
      selection.$change(x, y, max.width, max.height, ratio, true);
    } else if (aspect !== 'free') {
      const coverage = 0.9;
      const maxWidth = snapshotWidth * coverage;
      const maxHeight = snapshotHeight * coverage;
      const width = Math.min(maxWidth, maxHeight * ratio);
      const height = width / ratio;
      const x = (snapshotWidth - width) / 2;
      const y = (snapshotHeight - height) / 2;
      selection.$change(x, y, width, height, ratio, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect]);

  return <div ref={containerRef} className='size-full' />;
}
