import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { attachModalSlideZoomListeners } from '@/features/gallery/hooks/modal-slide-zoom-listeners';
import {
  DOUBLE_TAP_DELAY_MS,
  DOUBLE_TAP_DISTANCE_PX,
  DOUBLE_TAP_ZOOM,
  ZOOM_EPS,
  clampZoom,
  zoomPanAtPoint,
} from '@/features/gallery/hooks/modal-slide-zoom-math';

interface UseModalSlideZoomOptions {
  readonly photoId: string;
  readonly shouldRender: boolean;
  readonly isActive: boolean;
  readonly onZoomChange: (zoomed: boolean) => void;
  readonly gesturePolicy?: 'default' | 'pinchOnly';
}

export function useModalSlideZoom({
  photoId,
  shouldRender,
  isActive,
  onZoomChange,
  gesturePolicy = 'default',
}: UseModalSlideZoomOptions) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const xRef = useRef(0);
  const yRef = useRef(0);
  const pinchRef = useRef<{
    distance: number;
    scale: number;
    x: number;
    y: number;
  } | null>(null);
  const gestureRef = useRef<{
    scale: number;
    x: number;
    y: number;
  } | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const singleTouchRef = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const onZoomChangeRef = useRef(onZoomChange);
  const [touchLocked, setTouchLocked] = useState(false);

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange;
  }, [onZoomChange]);

  function applyTransform() {
    const el = contentRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${xRef.current}px, ${yRef.current}px, 0) scale(${scaleRef.current})`;
  }

  function reportZoom() {
    const zoomed = scaleRef.current > 1 + ZOOM_EPS;
    setTouchLocked(zoomed);
    onZoomChangeRef.current(zoomed);
  }

  function resetZoomInternal(notify: boolean) {
    scaleRef.current = 1;
    xRef.current = 0;
    yRef.current = 0;
    pinchRef.current = null;
    gestureRef.current = null;
    panRef.current = null;
    singleTouchRef.current = null;
    lastTapRef.current = null;
    applyTransform();
    setTouchLocked(false);
    if (notify) onZoomChangeRef.current(false);
  }

  function resetZoom() {
    resetZoomInternal(true);
  }

  function toggleZoomAtPoint(clientX: number, clientY: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;

    if (scaleRef.current > 1 + ZOOM_EPS) {
      resetZoomInternal(true);
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const nextScale = clampZoom(DOUBLE_TAP_ZOOM);
    const clamped = zoomPanAtPoint(
      rect,
      clientX,
      clientY,
      scaleRef.current,
      nextScale,
      xRef.current,
      yRef.current,
    );
    scaleRef.current = nextScale;
    xRef.current = clamped.x;
    yRef.current = clamped.y;
    applyTransform();
    reportZoom();
  }

  function handleTap(clientX: number, clientY: number) {
    const now = Date.now();
    const lastTap = lastTapRef.current;

    if (
      lastTap &&
      now - lastTap.time < DOUBLE_TAP_DELAY_MS &&
      Math.hypot(clientX - lastTap.x, clientY - lastTap.y) < DOUBLE_TAP_DISTANCE_PX
    ) {
      toggleZoomAtPoint(clientX, clientY);
      lastTapRef.current = null;
      return;
    }

    lastTapRef.current = { time: now, x: clientX, y: clientY };
  }

  const [prevIsActive, setPrevIsActive] = useState(isActive);
  if (prevIsActive !== isActive) {
    setPrevIsActive(isActive);
    if (!isActive) {
      setTouchLocked(false);
    }
  }

  useLayoutEffect(() => {
    if (isActive) return;
    scaleRef.current = 1;
    xRef.current = 0;
    yRef.current = 0;
    pinchRef.current = null;
    gestureRef.current = null;
    panRef.current = null;
    singleTouchRef.current = null;
    lastTapRef.current = null;
    applyTransform();
  }, [isActive]);

  useEffect(() => {
    if (!shouldRender || !isActive) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    return attachModalSlideZoomListeners({
      viewport,
      pinchOnly: gesturePolicy === 'pinchOnly',
      refs: {
        scaleRef,
        xRef,
        yRef,
        pinchRef,
        gestureRef,
        panRef,
        singleTouchRef,
        lastTapRef,
      },
      applyTransform,
      reportZoom,
      lockTouchZoom: () => {
        setTouchLocked(true);
        onZoomChangeRef.current(true);
      },
      handleTap,
      toggleZoomAtPoint,
    });
  }, [shouldRender, isActive, photoId, gesturePolicy]);

  return { viewportRef, contentRef, touchLocked, resetZoom };
}
