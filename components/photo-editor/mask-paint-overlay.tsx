'use client';

import { useEffect, useRef, useState } from 'react';
import type { BrushToolState } from '@/hooks/use-photo-editor';

interface MaskPaintOverlayProps {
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
}

const ROTATE_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='none' stroke='%23000' stroke-width='2.5' d='M20 12a8 8 0 1 1-2.3-5.5'/%3E%3Cpath fill='%23000' d='M20 4v6h-6'/%3E%3Cpath fill='none' stroke='%23fff' stroke-width='1.2' d='M20 12a8 8 0 1 1-2.3-5.5'/%3E%3Cpath fill='%23fff' d='M20 4v6h-6'/%3E%3C/svg%3E\") 12 12, grab";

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

function readCanvasLayout(canvas: HTMLCanvasElement): { left: number; top: number; width: number; height: number } | null {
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

function infiniteLineThrough(
  ox: number,
  oy: number,
  dirX: number,
  dirY: number,
  span: number
): { x1: number; y1: number; x2: number; y2: number } {
  const len = Math.hypot(dirX, dirY) || 1;
  const px = (-dirY / len) * span;
  const py = (dirX / len) * span;
  return { x1: ox - px, y1: oy - py, x2: ox + px, y2: oy + py };
}

function linearFeatherOffsetPx(feather: number, width: number, height: number): number {
  return Math.max(0, feather / 100) * Math.hypot(width, height);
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

type InteractionMode = 'create' | 'move' | 'rotate' | 'feather';
type HoverKind = 'default' | 'move' | 'rotate' | 'feather';

export function MaskPaintOverlay({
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
}: MaskPaintOverlayProps) {
  const paintingRef = useRef(false);
  const modeRef = useRef<InteractionMode>('create');
  const moveGrabOffsetUvRef = useRef({ x: 0, y: 0 });
  const moveTipOffsetUvRef = useRef({ x: 0, y: 0 });
  const rotateOriginUvRef = useRef({ x: 0, y: 0 });
  const rotateTipLenUvRef = useRef(0.2);
  const rotateStartDirAngleRef = useRef(0);
  const rotateStartPointerAngleRef = useRef(0);
  const featherOriginUvRef = useRef({ x: 0, y: 0 });
  const featherDirRef = useRef({ nx: 0, ny: 1 });
  const [layout, setLayout] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [hoverKind, setHoverKind] = useState<HoverKind>('default');

  useEffect(() => {
    if (!enabled || !canvas) return;
    const observer = new ResizeObserver(() => {
      const next = readCanvasLayout(canvas);
      if (next) setLayout(next);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [enabled, canvas]);

  if (!enabled) return null;

  function syncLayout() {
    if (!canvas) return;
    const next = readCanvasLayout(canvas);
    if (next) setLayout(next);
  }

  function hitTestLinear(
    uv: { x: number; y: number },
    currentLayout: { left: number; top: number; width: number; height: number },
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

  function applyFeatherFromPointer(
    uv: { x: number; y: number },
    currentLayout: { left: number; top: number; width: number; height: number }
  ) {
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

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!canvas) return;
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
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (paintingRef.current) onEndStroke();
    paintingRef.current = false;
    modeRef.current = 'create';
  }

  function handlePointerLeave() {
    if (!paintingRef.current) setHoverKind('default');
  }

  const displayTip = tipUv ?? paintOriginUv;
  const featherT = Math.min(1, Math.max(0, brush.feather / 100));
  const hardness = 1 - featherT;

  const originLeft = layout && paintOriginUv ? layout.left + paintOriginUv.x * layout.width : 0;
  const originTop = layout && paintOriginUv ? layout.top + paintOriginUv.y * layout.height : 0;
  const tipLeft = layout && displayTip ? layout.left + displayTip.x * layout.width : 0;
  const tipTop = layout && displayTip ? layout.top + displayTip.y * layout.height : 0;

  const brushRadiusPx = layout ? (brush.size / 100) * Math.min(layout.width, layout.height) * 0.25 : 12;
  const innerRadiusPx = Math.max(featherT >= 0.999 ? 1 : 0, brushRadiusPx * hardness);

  const shapeDx = tipLeft - originLeft;
  const shapeDy = tipTop - originTop;
  const dragLen = Math.hypot(shapeDx, shapeDy);
  const falloffDirX = dragLen > 0.5 ? shapeDx / dragLen : 0;
  const falloffDirY = dragLen > 0.5 ? shapeDy / dragLen : 1;
  const radialRadiusPx = dragLen;
  const radialInnerPx = Math.max(featherT >= 0.999 ? 1 : 0, radialRadiusPx * hardness);
  const featherOffsetPx = layout
    ? linearFeatherOffsetPx(brush.feather, layout.width, layout.height)
    : 0;
  const lineSpan = layout ? Math.hypot(layout.width, layout.height) * 2 : 2000;
  const solidLine =
    layout && paintOriginUv
      ? infiniteLineThrough(originLeft, originTop, falloffDirX, falloffDirY, lineSpan)
      : null;
  const featherLine =
    solidLine && featherOffsetPx > 1
      ? infiniteLineThrough(
          originLeft + falloffDirX * featherOffsetPx,
          originTop + falloffDirY * featherOffsetPx,
          falloffDirX,
          falloffDirY,
          lineSpan
        )
      : null;
  const showLinearGuide = Boolean(layout && brush.tool === 'linear' && paintOriginUv && displayTip);

  const featherCursor =
    Math.abs(falloffDirX) > Math.abs(falloffDirY) ? 'ew-resize' : 'ns-resize';
  const cursorStyle =
    hoverKind === 'rotate'
      ? ROTATE_CURSOR
      : hoverKind === 'feather'
        ? featherCursor
        : hoverKind === 'move'
          ? 'move'
          : brush.tool === 'linear'
            ? 'crosshair'
            : 'default';

  return (
    <div
      className='absolute inset-0 z-20 touch-none'
      style={{ cursor: cursorStyle }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
    >
      {layout && brush.tool === 'brush' && displayTip && (
        <>
          <div
            className='pointer-events-none absolute rounded-full border-2 border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]'
            style={{
              left: tipLeft,
              top: tipTop,
              width: brushRadiusPx * 2,
              height: brushRadiusPx * 2,
              transform: 'translate(-50%, -50%)',
            }}
          />
          {featherT > 0.02 && (
            <div
              className='pointer-events-none absolute rounded-full border border-white/70 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]'
              style={{
                left: tipLeft,
                top: tipTop,
                width: Math.max(2, innerRadiusPx * 2),
                height: Math.max(2, innerRadiusPx * 2),
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
        </>
      )}

      {showLinearGuide && solidLine && (
        <svg className='pointer-events-none absolute inset-0 size-full overflow-hidden'>
          <line
            x1={solidLine.x1}
            y1={solidLine.y1}
            x2={solidLine.x2}
            y2={solidLine.y2}
            stroke='rgba(255,255,255,0.95)'
            strokeWidth={2}
          />
          {featherLine && (
            <line
              x1={featherLine.x1}
              y1={featherLine.y1}
              x2={featherLine.x2}
              y2={featherLine.y2}
              stroke='rgba(255,255,255,0.7)'
              strokeWidth={1.5}
              strokeDasharray='6 4'
            />
          )}
        </svg>
      )}

      {layout && brush.tool === 'radial' && paintOriginUv && displayTip && radialRadiusPx > 0.5 && (
        <>
          <div
            className='pointer-events-none absolute rounded-full border-2 border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]'
            style={{
              left: originLeft,
              top: originTop,
              width: radialRadiusPx * 2,
              height: radialRadiusPx * 2,
              transform: 'translate(-50%, -50%)',
            }}
          />
          {featherT > 0.02 && (
            <div
              className='pointer-events-none absolute rounded-full border border-white/70 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]'
              style={{
                left: originLeft,
                top: originTop,
                width: Math.max(2, radialInnerPx * 2),
                height: Math.max(2, radialInnerPx * 2),
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
