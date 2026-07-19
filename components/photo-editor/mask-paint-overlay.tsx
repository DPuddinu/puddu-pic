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
  readonly onEndStroke: () => void;
}

function clientToUv(canvas: HTMLCanvasElement, clientX: number, clientY: number): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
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
  onEndStroke,
}: MaskPaintOverlayProps) {
  const paintingRef = useRef(false);
  const movingOriginRef = useRef(false);
  const [layout, setLayout] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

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

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!canvas) return;
    syncLayout();
    const uv = clientToUv(canvas, event.clientX, event.clientY);
    if (!uv) return;
    event.currentTarget.setPointerCapture(event.pointerId);

    if (brush.moveOrigin) {
      movingOriginRef.current = true;
      onPaintOriginChange(uv);
      onTipChange(uv);
      return;
    }

    paintingRef.current = true;
    onPaintOriginChange(uv);
    onTipChange(uv);
    onBeginStroke(uv.x, uv.y);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!canvas) return;
    syncLayout();
    const uv = clientToUv(canvas, event.clientX, event.clientY);
    if (!uv) return;

    if (movingOriginRef.current) {
      onPaintOriginChange(uv);
      onTipChange(uv);
      return;
    }

    if (!paintingRef.current) return;
    onTipChange(uv);
    onStroke(uv.x, uv.y);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (paintingRef.current) onEndStroke();
    paintingRef.current = false;
    movingOriginRef.current = false;
  }

  const displayTip = tipUv ?? paintOriginUv;
  const brushRadiusPx = layout ? (brush.size / 100) * Math.min(layout.width, layout.height) * 0.25 : 12;
  const featherT = Math.min(1, Math.max(0, brush.feather / 100));
  const hardness = 1 - featherT;
  const innerRadiusPx = Math.max(featherT >= 0.999 ? 1 : 0, brushRadiusPx * hardness);
  const tipLeft = layout && displayTip ? layout.left + displayTip.x * layout.width : 0;
  const tipTop = layout && displayTip ? layout.top + displayTip.y * layout.height : 0;

  return (
    <div
      className='absolute inset-0 z-20 touch-none'
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {layout && displayTip && (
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
    </div>
  );
}
