import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_EPS = 0.02;
const DOUBLE_TAP_ZOOM = 2;
const DOUBLE_TAP_DELAY_MS = 300;
const DOUBLE_TAP_DISTANCE_PX = 30;
const TAP_MOVE_THRESHOLD_PX = 10;

interface SafariGestureEvent extends Event {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
}

function isSafariGestureEvent(event: Event): event is SafariGestureEvent {
  if (!('scale' in event) || !('clientX' in event) || !('clientY' in event)) return false;
  return typeof Reflect.get(event, 'scale') === 'number';
}

function clampZoom(scale: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

function touchDistance(a: Touch, b: Touch) {
  return Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
}

function touchMidpoint(a: Touch, b: Touch) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

function clampPan(scale: number, x: number, y: number, width: number, height: number) {
  if (scale <= 1 + ZOOM_EPS) return { x: 0, y: 0 };
  const maxX = ((scale - 1) * width) / 2;
  const maxY = ((scale - 1) * height) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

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
    const offsetX = clientX - rect.left - rect.width / 2;
    const offsetY = clientY - rect.top - rect.height / 2;
    const nextScale = clampZoom(DOUBLE_TAP_ZOOM);
    const focalX = (offsetX - xRef.current) / scaleRef.current;
    const focalY = (offsetY - yRef.current) / scaleRef.current;

    scaleRef.current = nextScale;
    xRef.current = offsetX - focalX * nextScale;
    yRef.current = offsetY - focalY * nextScale;

    const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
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
    const pinchOnly = gesturePolicy === 'pinchOnly';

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
      const offsetX = clientX - rect.left - rect.width / 2;
      const offsetY = clientY - rect.top - rect.height / 2;
      const focalX = (offsetX - originX) / prevScale;
      const focalY = (offsetY - originY) / prevScale;
      scaleRef.current = nextScale;
      xRef.current = offsetX - focalX * nextScale;
      yRef.current = offsetY - focalY * nextScale;
      const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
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
        setTouchLocked(true);
        onZoomChangeRef.current(true);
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
      setTouchLocked(true);
      onZoomChangeRef.current(true);
    };

    const onGestureChange = (event: Event) => {
      if (!isSafariGestureEvent(event)) return;
      event.preventDefault();
      const gesture = gestureRef.current;
      if (!gesture) return;
      const nextScale = clampZoom(gesture.scale * event.scale);
      applyZoomAtPoint(
        event.clientX,
        event.clientY,
        gesture.scale,
        nextScale,
        gesture.x,
        gesture.y,
      );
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
  }, [shouldRender, isActive, photoId, gesturePolicy]);

  return { viewportRef, contentRef, touchLocked, resetZoom };
}
