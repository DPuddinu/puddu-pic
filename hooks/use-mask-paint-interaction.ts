'use client';

import { useEffect, useRef, useState } from 'react';
import type { BrushToolState } from '@/hooks/use-photo-editor';
import { linearFeatherOffsetPx } from '@/lib/photo-editor/mask-paint-guides';

type InteractionMode = 'create' | 'move' | 'rotate' | 'feather';
type HoverKind = 'default' | 'move' | 'rotate' | 'feather';

export type CanvasLayout = { left: number; top: number; width: number; height: number };

function clientToUv(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  mode: 'inside' | 'clamp' | 'free'
): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  let x = (clientX - rect.left) / rect.width;
  let y = (clientY - rect.top) / rect.height;
  if (mode === 'free') return { x, y };
  if (mode === 'clamp') {
    x = Math.min(1, Math.max(0, x));
    y = Math.min(1, Math.max(0, y));
    return { x, y };
  }
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

function readCanvasLayout(canvas: HTMLCanvasElement): CanvasLayout | null {
  const parent = canvas.parentElement;
  if (!parent) return null;
  const canvasRect = canvas.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  return {
    left: canvasRect.left - parentRect.left,
    top: canvasRect.top - parentRect.top,
    width: canvasRect.width,
    height: canvasRect.height,
  };
}

function linearFalloffDir(
  ox: number,
  oy: number,
  tx: number,
  ty: number
): { nx: number; ny: number } {
  const dx = tx - ox;
  const dy = ty - oy;
  const dragLen = Math.hypot(dx, dy);
  if (dragLen > 0.5) return { nx: dx / dragLen, ny: dy / dragLen };
  return { nx: 0, ny: 1 };
}

export interface UseMaskPaintInteractionArgs {
  readonly enabled: boolean;
  readonly canvas: HTMLCanvasElement | null;
  readonly brush: BrushToolState;
  readonly paintOriginUv: { x: number; y: number } | null;
  readonly tipUv: { x: number; y: number } | null;
  readonly onPaintOriginChange: (uv: { x: number; y: number } | null) => void;
  readonly onTipChange: (uv: { x: number; y: number } | null) => void;
  readonly onBeginStroke: (uvX: number, uvY: number) => void;
  readonly onStroke: (uvX: number, uvY: number) => void;
  readonly onBeginShapeMove: (originX: number, originY: number, tipX: number, tipY: number) => void;
  readonly onShapeMove: (originX: number, originY: number, tipX: number, tipY: number) => void;
  readonly onBeginFeatherAdjust: () => void;
  readonly onFeatherChange: (feather: number) => void;
  readonly onEndStroke: () => void;
  readonly onCancelStroke: () => void;
}

export function useMaskPaintInteraction({
  enabled,
  canvas,
  brush,
  paintOriginUv,
  tipUv,
  onPaintOriginChange,
  onTipChange,
  onBeginStroke,
  onStroke,
  onBeginShapeMove,
  onShapeMove,
  onBeginFeatherAdjust,
  onFeatherChange,
  onEndStroke,
  onCancelStroke,
}: UseMaskPaintInteractionArgs) {
  const paintingRef = useRef(false);
  const modeRef = useRef<InteractionMode>('create');
  const activePointersRef = useRef(new Set<number>());
  const paintPointerIdRef = useRef<number | null>(null);
  const multiTouchRef = useRef(false);
  const moveGrabOffsetUvRef = useRef({ x: 0, y: 0 });
  const moveTipOffsetUvRef = useRef({ x: 0, y: 0 });
  const rotateOriginUvRef = useRef({ x: 0, y: 0 });
  const rotateTipLenUvRef = useRef(0.2);
  const rotateStartDirAngleRef = useRef(0);
  const rotateStartPointerAngleRef = useRef(0);
  const featherOriginUvRef = useRef({ x: 0, y: 0 });
  const featherDirRef = useRef({ nx: 0, ny: 1 });
  const [layout, setLayout] = useState<CanvasLayout | null>(null);
  const [hoverKind, setHoverKind] = useState<HoverKind>('default');

  function publishLayout(next: CanvasLayout) {
    setLayout((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
      ) {
        return prev;
      }
      return next;
    });
  }

  useEffect(() => {
    if (!enabled || !canvas) return;
    const parent = canvas.parentElement;
    let rafId = 0;

    function refreshLayout() {
      if (!canvas) return;
      const next = readCanvasLayout(canvas);
      if (next) publishLayout(next);
    }

    refreshLayout();
    const observer = new ResizeObserver(() => {
      refreshLayout();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(refreshLayout);
    });
    observer.observe(canvas);
    if (parent) observer.observe(parent);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [enabled, canvas]);

  function syncLayout() {
    if (!canvas) return;
    const next = readCanvasLayout(canvas);
    if (next) publishLayout(next);
  }

  function hitTestLinear(
    uv: { x: number; y: number },
    currentLayout: CanvasLayout,
    origin: { x: number; y: number },
    tip: { x: number; y: number }
  ): HoverKind | null {
    const ox = currentLayout.left + origin.x * currentLayout.width;
    const oy = currentLayout.top + origin.y * currentLayout.height;
    const tx = currentLayout.left + tip.x * currentLayout.width;
    const ty = currentLayout.top + tip.y * currentLayout.height;
    const px = currentLayout.left + uv.x * currentLayout.width;
    const py = currentLayout.top + uv.y * currentLayout.height;
    const { nx, ny } = linearFalloffDir(ox, oy, tx, ty);
    const featherOffsetPx = linearFeatherOffsetPx(brush.feather, currentLayout.width, currentLayout.height);
    const t = (px - ox) * nx + (py - oy) * ny;
    const lineHitPad = 14;
    const bandPad = 16;
    const pullOutPad = 28;

    if (Math.abs(t) <= lineHitPad) return 'rotate';
    if (featherOffsetPx > 1) {
      if (Math.abs(t - featherOffsetPx) <= bandPad) return 'feather';
      if (t > lineHitPad && t < featherOffsetPx - bandPad) return 'move';
    } else if (t > lineHitPad && t <= pullOutPad) {
      return 'feather';
    }
    return null;
  }

  function applyFeatherFromPointer(uv: { x: number; y: number }, currentLayout: CanvasLayout) {
    const origin = featherOriginUvRef.current;
    const { nx, ny } = featherDirRef.current;
    const ox = currentLayout.left + origin.x * currentLayout.width;
    const oy = currentLayout.top + origin.y * currentLayout.height;
    const px = currentLayout.left + uv.x * currentLayout.width;
    const py = currentLayout.top + uv.y * currentLayout.height;
    const t = Math.max(0, (px - ox) * nx + (py - oy) * ny);
    const diagonal = Math.hypot(currentLayout.width, currentLayout.height) || 1;
    const feather = (t / diagonal) * 100;
    const tip = {
      x: origin.x + (nx * t) / currentLayout.width,
      y: origin.y + (ny * t) / currentLayout.height,
    };
    onTipChange(tip);
    onFeatherChange(feather);
  }

  function releasePointer(target: EventTarget & HTMLDivElement, pointerId: number) {
    if (target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  }

  function cancelActiveStroke(target: EventTarget & HTMLDivElement) {
    if (!paintingRef.current) return;
    const paintId = paintPointerIdRef.current;
    if (paintId !== null) releasePointer(target, paintId);
    onCancelStroke();
    paintingRef.current = false;
    modeRef.current = 'create';
    paintPointerIdRef.current = null;
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!canvas) return;
    activePointersRef.current.add(event.pointerId);

    if (activePointersRef.current.size > 1 || multiTouchRef.current) {
      cancelActiveStroke(event.currentTarget);
      multiTouchRef.current = true;
      return;
    }

    syncLayout();
    const uv = clientToUv(canvas, event.clientX, event.clientY, 'inside');
    if (!uv) return;

    const currentLayout = readCanvasLayout(canvas);
    const displayTip = tipUv ?? paintOriginUv;
    let startMove = false;
    let startRotate = false;
    let startFeather = false;

    if (currentLayout && paintOriginUv && displayTip) {
      const ox = currentLayout.left + paintOriginUv.x * currentLayout.width;
      const oy = currentLayout.top + paintOriginUv.y * currentLayout.height;
      const tx = currentLayout.left + displayTip.x * currentLayout.width;
      const ty = currentLayout.top + displayTip.y * currentLayout.height;
      const px = currentLayout.left + uv.x * currentLayout.width;
      const py = currentLayout.top + uv.y * currentLayout.height;
      const featherT = Math.min(1, Math.max(0, brush.feather / 100));

      if (brush.tool === 'radial') {
        const radiusPx = Math.hypot(tx - ox, ty - oy);
        if (radiusPx > 0.5) {
          const hardness = 1 - featherT;
          const innerPx = Math.max(featherT >= 0.999 ? 1 : 0, radiusPx * hardness);
          const hitPx = Math.max(14, innerPx);
          if (Math.hypot(px - ox, py - oy) <= hitPx) {
            startMove = true;
          }
        }
      }

      if (brush.tool === 'linear') {
        const hit = hitTestLinear(uv, currentLayout, paintOriginUv, displayTip);
        if (hit === 'rotate') startRotate = true;
        else if (hit === 'feather') startFeather = true;
        else if (hit === 'move') startMove = true;
      }
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    paintingRef.current = true;
    paintPointerIdRef.current = event.pointerId;

    if (startRotate && paintOriginUv && displayTip) {
      modeRef.current = 'rotate';
      rotateOriginUvRef.current = paintOriginUv;
      const tipDx = displayTip.x - paintOriginUv.x;
      const tipDy = displayTip.y - paintOriginUv.y;
      rotateTipLenUvRef.current = Math.max(0.08, Math.hypot(tipDx, tipDy));
      rotateStartDirAngleRef.current = Math.atan2(tipDy, tipDx);
      rotateStartPointerAngleRef.current = Math.atan2(uv.y - paintOriginUv.y, uv.x - paintOriginUv.x);
      onBeginShapeMove(paintOriginUv.x, paintOriginUv.y, displayTip.x, displayTip.y);
      return;
    }

    if (startFeather && paintOriginUv && displayTip && currentLayout) {
      modeRef.current = 'feather';
      featherOriginUvRef.current = paintOriginUv;
      const ox = currentLayout.left + paintOriginUv.x * currentLayout.width;
      const oy = currentLayout.top + paintOriginUv.y * currentLayout.height;
      const tx = currentLayout.left + displayTip.x * currentLayout.width;
      const ty = currentLayout.top + displayTip.y * currentLayout.height;
      featherDirRef.current = linearFalloffDir(ox, oy, tx, ty);
      onBeginFeatherAdjust();
      const freeUv = clientToUv(canvas, event.clientX, event.clientY, 'free');
      if (freeUv) applyFeatherFromPointer(freeUv, currentLayout);
      return;
    }

    if (startMove && paintOriginUv && displayTip) {
      modeRef.current = 'move';
      moveGrabOffsetUvRef.current = {
        x: uv.x - paintOriginUv.x,
        y: uv.y - paintOriginUv.y,
      };
      moveTipOffsetUvRef.current = {
        x: displayTip.x - paintOriginUv.x,
        y: displayTip.y - paintOriginUv.y,
      };
      onBeginShapeMove(paintOriginUv.x, paintOriginUv.y, displayTip.x, displayTip.y);
      return;
    }

    modeRef.current = 'create';
    onPaintOriginChange(uv);
    onTipChange(uv);
    onBeginStroke(uv.x, uv.y);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!canvas) return;
    if (multiTouchRef.current) return;
    if (paintPointerIdRef.current !== null && event.pointerId !== paintPointerIdRef.current) return;

    syncLayout();
    if (paintingRef.current && modeRef.current === 'feather') {
      const freeUv = clientToUv(canvas, event.clientX, event.clientY, 'free');
      const currentLayout = readCanvasLayout(canvas);
      if (freeUv && currentLayout) applyFeatherFromPointer(freeUv, currentLayout);
      return;
    }

    const allowOutside = brush.tool === 'linear' || brush.tool === 'radial';
    const uv = clientToUv(
      canvas,
      event.clientX,
      event.clientY,
      paintingRef.current && allowOutside ? 'clamp' : 'inside'
    );
    if (!uv) {
      if (!paintingRef.current) setHoverKind('default');
      return;
    }

    if (!paintingRef.current) {
      const currentLayout = readCanvasLayout(canvas);
      const displayTip = tipUv ?? paintOriginUv;
      if (brush.tool === 'linear' && currentLayout && paintOriginUv && displayTip) {
        setHoverKind(hitTestLinear(uv, currentLayout, paintOriginUv, displayTip) ?? 'default');
      } else {
        setHoverKind('default');
      }
      return;
    }

    if (modeRef.current === 'rotate') {
      const origin = rotateOriginUvRef.current;
      const pointerAngle = Math.atan2(uv.y - origin.y, uv.x - origin.x);
      const angle = rotateStartDirAngleRef.current + (pointerAngle - rotateStartPointerAngleRef.current);
      const len = rotateTipLenUvRef.current;
      const tip = {
        x: origin.x + Math.cos(angle) * len,
        y: origin.y + Math.sin(angle) * len,
      };
      onPaintOriginChange(origin);
      onTipChange(tip);
      onShapeMove(origin.x, origin.y, tip.x, tip.y);
      return;
    }

    if (modeRef.current === 'move') {
      const origin = {
        x: uv.x - moveGrabOffsetUvRef.current.x,
        y: uv.y - moveGrabOffsetUvRef.current.y,
      };
      const tip = {
        x: origin.x + moveTipOffsetUvRef.current.x,
        y: origin.y + moveTipOffsetUvRef.current.y,
      };
      onPaintOriginChange(origin);
      onTipChange(tip);
      onShapeMove(origin.x, origin.y, tip.x, tip.y);
      return;
    }

    onTipChange(uv);
    onStroke(uv.x, uv.y);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    activePointersRef.current.delete(event.pointerId);
    releasePointer(event.currentTarget, event.pointerId);

    if (multiTouchRef.current) {
      if (activePointersRef.current.size === 0) {
        multiTouchRef.current = false;
        paintPointerIdRef.current = null;
      }
      return;
    }

    if (
      paintingRef.current &&
      (paintPointerIdRef.current === null || event.pointerId === paintPointerIdRef.current)
    ) {
      onEndStroke();
      paintingRef.current = false;
      modeRef.current = 'create';
      paintPointerIdRef.current = null;
    }
  }

  function handlePointerLeave() {
    if (!paintingRef.current) setHoverKind('default');
  }

  return {
    layout,
    hoverKind,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerLeave,
  };
}
