import type { RefObject } from 'react';
import {
  TAP_MOVE_THRESHOLD_PX,
  ZOOM_EPS,
  clampPan,
  clampZoom,
  isSafariGestureEvent,
  touchDistance,
  touchMidpoint,
  zoomPanAtPoint,
} from '@/features/gallery/hooks/modal-slide-zoom-math';

export interface ModalSlideZoomRefs {
  readonly scaleRef: RefObject<number>;
  readonly xRef: RefObject<number>;
  readonly yRef: RefObject<number>;
  readonly pinchRef: RefObject<{ distance: number; scale: number; x: number; y: number } | null>;
  readonly gestureRef: RefObject<{ scale: number; x: number; y: number } | null>;
  readonly panRef: RefObject<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>;
  readonly singleTouchRef: RefObject<{ startX: number; startY: number; moved: boolean } | null>;
  readonly lastTapRef: RefObject<{ time: number; x: number; y: number } | null>;
}

interface AttachZoomListenersOptions {
  readonly viewport: HTMLDivElement;
  readonly pinchOnly: boolean;
  readonly refs: ModalSlideZoomRefs;
  readonly applyTransform: () => void;
  readonly reportZoom: () => void;
  readonly lockTouchZoom: () => void;
  readonly handleTap: (clientX: number, clientY: number) => void;
  readonly toggleZoomAtPoint: (clientX: number, clientY: number) => void;
}

export function attachModalSlideZoomListeners({
  viewport,
  pinchOnly,
  refs,
  applyTransform,
  reportZoom,
  lockTouchZoom,
  handleTap,
  toggleZoomAtPoint,
}: AttachZoomListenersOptions) {
  const { scaleRef, xRef, yRef, pinchRef, gestureRef, panRef, singleTouchRef, lastTapRef } = refs;

  const settlePan = () => {
    const rect = viewport.getBoundingClientRect();
    const next = clampPan(scaleRef.current, xRef.current, yRef.current, rect.width, rect.height);
    xRef.current = next.x;
    yRef.current = next.y;
    if (scaleRef.current <= 1 + ZOOM_EPS) {
      scaleRef.current = 1;
      xRef.current = 0;
      yRef.current = 0;
    }
    applyTransform();
    reportZoom();
  };

  const applyZoomAtPoint = (
    clientX: number,
    clientY: number,
    prevScale: number,
    nextScale: number,
    originX: number,
    originY: number,
  ) => {
    const rect = viewport.getBoundingClientRect();
    scaleRef.current = nextScale;
    const clamped = zoomPanAtPoint(rect, clientX, clientY, prevScale, nextScale, originX, originY);
    xRef.current = clamped.x;
    yRef.current = clamped.y;
    applyTransform();
    reportZoom();
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      const a = event.touches.item(0);
      const b = event.touches.item(1);
      if (!a || !b) return;
      singleTouchRef.current = null;
      lastTapRef.current = null;
      lockTouchZoom();
      pinchRef.current = {
        distance: touchDistance(a, b),
        scale: scaleRef.current,
        x: xRef.current,
        y: yRef.current,
      };
      panRef.current = null;
      return;
    }

    if (event.touches.length === 1) {
      const t = event.touches.item(0);
      if (!t) return;
      singleTouchRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        moved: false,
      };

      if (!pinchOnly && scaleRef.current > 1 + ZOOM_EPS) {
        pinchRef.current = null;
        panRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          originX: xRef.current,
          originY: yRef.current,
        };
      }
    }
  };

  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length === 2 && pinchRef.current) {
      event.preventDefault();
      const a = event.touches.item(0);
      const b = event.touches.item(1);
      if (!a || !b) return;

      const pinch = pinchRef.current;
      if (pinch.distance <= 0) return;

      const nextScale = clampZoom(pinch.scale * (touchDistance(a, b) / pinch.distance));
      const mid = touchMidpoint(a, b);
      applyZoomAtPoint(mid.x, mid.y, pinch.scale, nextScale, pinch.x, pinch.y);
      return;
    }

    if (
      !pinchOnly &&
      event.touches.length === 1 &&
      panRef.current &&
      scaleRef.current > 1 + ZOOM_EPS
    ) {
      event.preventDefault();
      const t = event.touches.item(0);
      if (!t) return;
      if (singleTouchRef.current) {
        const dx = t.clientX - singleTouchRef.current.startX;
        const dy = t.clientY - singleTouchRef.current.startY;
        if (Math.hypot(dx, dy) > TAP_MOVE_THRESHOLD_PX) {
          singleTouchRef.current.moved = true;
        }
      }
      const pan = panRef.current;
      const rect = viewport.getBoundingClientRect();
      const next = clampPan(
        scaleRef.current,
        pan.originX + (t.clientX - pan.startX),
        pan.originY + (t.clientY - pan.startY),
        rect.width,
        rect.height,
      );
      xRef.current = next.x;
      yRef.current = next.y;
      applyTransform();
    }
  };

  const onTouchEnd = (event: TouchEvent) => {
    if (event.touches.length < 2) {
      pinchRef.current = null;
    }
    if (event.touches.length === 0) {
      const touch = event.changedTouches.item(0);
      if (!pinchOnly && touch && singleTouchRef.current && !singleTouchRef.current.moved) {
        handleTap(touch.clientX, touch.clientY);
      }
      singleTouchRef.current = null;
      panRef.current = null;
      settlePan();
    } else if (!pinchOnly && event.touches.length === 1 && scaleRef.current > 1 + ZOOM_EPS) {
      const t = event.touches.item(0);
      if (!t) return;
      singleTouchRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        moved: false,
      };
      panRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        originX: xRef.current,
        originY: yRef.current,
      };
    }
  };

  const onDoubleClick = (event: MouseEvent) => {
    if (pinchOnly) return;
    event.preventDefault();
    toggleZoomAtPoint(event.clientX, event.clientY);
  };

  const onWheel = (event: WheelEvent) => {
    const rect = viewport.getBoundingClientRect();

    if (event.ctrlKey) {
      event.preventDefault();
      const prevScale = scaleRef.current;
      const nextScale = clampZoom(prevScale * Math.exp(-event.deltaY * 0.01));
      if (Math.abs(nextScale - prevScale) < 1e-4) {
        settlePan();
        return;
      }
      applyZoomAtPoint(
        event.clientX,
        event.clientY,
        prevScale,
        nextScale,
        xRef.current,
        yRef.current,
      );
      return;
    }

    if (scaleRef.current > 1 + ZOOM_EPS) {
      event.preventDefault();
      const next = clampPan(
        scaleRef.current,
        xRef.current - event.deltaX,
        yRef.current - event.deltaY,
        rect.width,
        rect.height,
      );
      xRef.current = next.x;
      yRef.current = next.y;
      applyTransform();
    }
  };

  const onGestureStart = (event: Event) => {
    if (!isSafariGestureEvent(event)) return;
    event.preventDefault();
    singleTouchRef.current = null;
    lastTapRef.current = null;
    pinchRef.current = null;
    panRef.current = null;
    gestureRef.current = {
      scale: scaleRef.current,
      x: xRef.current,
      y: yRef.current,
    };
    lockTouchZoom();
  };

  const onGestureChange = (event: Event) => {
    if (!isSafariGestureEvent(event)) return;
    event.preventDefault();
    const gesture = gestureRef.current;
    if (!gesture) return;
    const nextScale = clampZoom(gesture.scale * event.scale);
    applyZoomAtPoint(event.clientX, event.clientY, gesture.scale, nextScale, gesture.x, gesture.y);
  };

  const onGestureEnd = (event: Event) => {
    if (!isSafariGestureEvent(event)) return;
    event.preventDefault();
    gestureRef.current = null;
    settlePan();
  };

  viewport.addEventListener('touchstart', onTouchStart, { passive: true });
  viewport.addEventListener('touchmove', onTouchMove, { passive: false });
  viewport.addEventListener('touchend', onTouchEnd);
  viewport.addEventListener('touchcancel', onTouchEnd);
  viewport.addEventListener('dblclick', onDoubleClick);
  viewport.addEventListener('wheel', onWheel, { passive: false });
  viewport.addEventListener('gesturestart', onGestureStart, { passive: false });
  viewport.addEventListener('gesturechange', onGestureChange, { passive: false });
  viewport.addEventListener('gestureend', onGestureEnd, { passive: false });

  return () => {
    viewport.removeEventListener('touchstart', onTouchStart);
    viewport.removeEventListener('touchmove', onTouchMove);
    viewport.removeEventListener('touchend', onTouchEnd);
    viewport.removeEventListener('touchcancel', onTouchEnd);
    viewport.removeEventListener('dblclick', onDoubleClick);
    viewport.removeEventListener('wheel', onWheel);
    viewport.removeEventListener('gesturestart', onGestureStart);
    viewport.removeEventListener('gesturechange', onGestureChange);
    viewport.removeEventListener('gestureend', onGestureEnd);
  };
}
