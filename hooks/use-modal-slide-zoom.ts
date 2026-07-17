import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_EPS = 0.02;
const DOUBLE_TAP_ZOOM = 2;
const DOUBLE_TAP_DELAY_MS = 300;
const DOUBLE_TAP_DISTANCE_PX = 30;
const TAP_MOVE_THRESHOLD_PX = 10;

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
}

export function useModalSlideZoom({ photoId, shouldRender, isActive, onZoomChange }: UseModalSlideZoomOptions) {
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

  function resetZoom(notify: boolean) {
    scaleRef.current = 1;
    xRef.current = 0;
    yRef.current = 0;
    pinchRef.current = null;
    panRef.current = null;
    singleTouchRef.current = null;
    lastTapRef.current = null;
    applyTransform();
    setTouchLocked(false);
    if (notify) onZoomChangeRef.current(false);
  }

  function toggleZoomAtPoint(clientX: number, clientY: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;

    if (scaleRef.current > 1 + ZOOM_EPS) {
      resetZoom(true);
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
    panRef.current = null;
    singleTouchRef.current = null;
    lastTapRef.current = null;
    applyTransform();
  }, [isActive]);

  useEffect(() => {
    if (!shouldRender || !isActive) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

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

        if (scaleRef.current > 1 + ZOOM_EPS) {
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
        const rect = viewport.getBoundingClientRect();
        const offsetX = mid.x - rect.left - rect.width / 2;
        const offsetY = mid.y - rect.top - rect.height / 2;
        const focalX = (offsetX - pinch.x) / pinch.scale;
        const focalY = (offsetY - pinch.y) / pinch.scale;

        scaleRef.current = nextScale;
        xRef.current = offsetX - focalX * nextScale;
        yRef.current = offsetY - focalY * nextScale;

        const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
        xRef.current = clamped.x;
        yRef.current = clamped.y;
        applyTransform();
        reportZoom();
        return;
      }

      if (event.touches.length === 1 && panRef.current && scaleRef.current > 1 + ZOOM_EPS) {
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
          rect.height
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
        if (touch && singleTouchRef.current && !singleTouchRef.current.moved) {
          handleTap(touch.clientX, touch.clientY);
        }
        singleTouchRef.current = null;
        panRef.current = null;
        settlePan();
      } else if (event.touches.length === 1 && scaleRef.current > 1 + ZOOM_EPS) {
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
      event.preventDefault();
      toggleZoomAtPoint(event.clientX, event.clientY);
    };

    const onWheel = (event: WheelEvent) => {
      const rect = viewport.getBoundingClientRect();

      if (event.ctrlKey) {
        event.preventDefault();
        const offsetX = event.clientX - rect.left - rect.width / 2;
        const offsetY = event.clientY - rect.top - rect.height / 2;
        const prevScale = scaleRef.current;
        const nextScale = clampZoom(prevScale * Math.exp(-event.deltaY * 0.01));
        if (Math.abs(nextScale - prevScale) < 1e-4) {
          settlePan();
          return;
        }

        const focalX = (offsetX - xRef.current) / prevScale;
        const focalY = (offsetY - yRef.current) / prevScale;
        scaleRef.current = nextScale;
        xRef.current = offsetX - focalX * nextScale;
        yRef.current = offsetY - focalY * nextScale;

        const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
        xRef.current = clamped.x;
        yRef.current = clamped.y;
        applyTransform();
        reportZoom();
        return;
      }

      if (scaleRef.current > 1 + ZOOM_EPS) {
        event.preventDefault();
        const next = clampPan(
          scaleRef.current,
          xRef.current - event.deltaX,
          yRef.current - event.deltaY,
          rect.width,
          rect.height
        );
        xRef.current = next.x;
        yRef.current = next.y;
        applyTransform();
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd);
    viewport.addEventListener('touchcancel', onTouchEnd);
    viewport.addEventListener('dblclick', onDoubleClick);
    viewport.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
      viewport.removeEventListener('dblclick', onDoubleClick);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [shouldRender, isActive, photoId]);

  return { viewportRef, contentRef, touchLocked };
}
