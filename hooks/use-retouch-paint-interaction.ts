'use client';

import { useEffect, useRef, useState } from 'react';
import type { RetouchToolState } from '@/hooks/use-photo-editor';

export type CanvasLayout = { left: number; top: number; width: number; height: number };

function clientToUv(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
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

export interface UseRetouchPaintInteractionArgs {
  readonly enabled: boolean;
  readonly canvas: HTMLCanvasElement | null;
  readonly tool: RetouchToolState;
  readonly tipUv: { x: number; y: number } | null;
  readonly onTipChange: (uv: { x: number; y: number } | null) => void;
  readonly onSetSource: (uvX: number, uvY: number) => void;
  readonly onBeginStroke: (uvX: number, uvY: number) => void;
  readonly onStroke: (uvX: number, uvY: number) => void;
  readonly onEndStroke: () => void;
}

export function useRetouchPaintInteraction({
  enabled,
  canvas,
  tool,
  tipUv,
  onTipChange,
  onSetSource,
  onBeginStroke,
  onStroke,
  onEndStroke,
}: UseRetouchPaintInteractionArgs) {
  const paintingRef = useRef(false);
  const [layout, setLayout] = useState<CanvasLayout | null>(null);

  useEffect(() => {
    if (!canvas) {
      setLayout(null);
      return;
    }
    const sync = () => setLayout(readCanvasLayout(canvas));
    sync();
    const parent = canvas.parentElement;
    const observer = parent ? new ResizeObserver(sync) : null;
    observer?.observe(parent!);
    window.addEventListener('resize', sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [canvas]);

  useEffect(() => {
    if (!enabled || !canvas) return;

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      const uv = clientToUv(canvas!, event.clientX, event.clientY);
      if (!uv) return;
      event.preventDefault();
      canvas!.setPointerCapture(event.pointerId);
      onTipChange(uv);
      if (event.altKey || tool.pickSource) {
        onSetSource(uv.x, uv.y);
        return;
      }
      if (!tool.sourceUv || tool.workingWidth <= 0) return;
      paintingRef.current = true;
      onBeginStroke(uv.x, uv.y);
    }

    function onPointerMove(event: PointerEvent) {
      const uv = clientToUv(canvas!, event.clientX, event.clientY);
      onTipChange(uv);
      if (!paintingRef.current || !uv) return;
      onStroke(uv.x, uv.y);
    }

    function onPointerUp(event: PointerEvent) {
      if (!paintingRef.current) return;
      paintingRef.current = false;
      try {
        canvas!.releasePointerCapture(event.pointerId);
      } catch {
      }
      onEndStroke();
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    };
  }, [enabled, canvas, tool.sourceUv, tool.workingWidth, tool.pickSource, onTipChange, onSetSource, onBeginStroke, onStroke, onEndStroke]);

  return { layout, tipUv };
}
