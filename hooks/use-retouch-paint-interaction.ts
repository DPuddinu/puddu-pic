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
  readonly onCancelStroke: () => void;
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
  onCancelStroke,
}: UseRetouchPaintInteractionArgs) {
  const paintingRef = useRef(false);
  const activePointersRef = useRef(new Set<number>());
  const paintPointerIdRef = useRef<number | null>(null);
  const multiTouchRef = useRef(false);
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

    function releasePointer(pointerId: number) {
      try {
        canvas!.releasePointerCapture(pointerId);
      } catch {
      }
    }

    function cancelActiveStroke() {
      if (!paintingRef.current) return;
      const paintId = paintPointerIdRef.current;
      if (paintId !== null) releasePointer(paintId);
      onCancelStroke();
      paintingRef.current = false;
      paintPointerIdRef.current = null;
    }

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      activePointersRef.current.add(event.pointerId);

      if (activePointersRef.current.size > 1 || multiTouchRef.current) {
        cancelActiveStroke();
        multiTouchRef.current = true;
        return;
      }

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
      paintPointerIdRef.current = event.pointerId;
      onBeginStroke(uv.x, uv.y);
    }

    function onPointerMove(event: PointerEvent) {
      if (multiTouchRef.current) return;
      if (paintPointerIdRef.current !== null && event.pointerId !== paintPointerIdRef.current) return;
      const uv = clientToUv(canvas!, event.clientX, event.clientY);
      onTipChange(uv);
      if (!paintingRef.current || !uv) return;
      onStroke(uv.x, uv.y);
    }

    function onPointerUp(event: PointerEvent) {
      activePointersRef.current.delete(event.pointerId);
      releasePointer(event.pointerId);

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
        paintingRef.current = false;
        paintPointerIdRef.current = null;
        onEndStroke();
      }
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
  }, [
    enabled,
    canvas,
    tool.sourceUv,
    tool.workingWidth,
    tool.pickSource,
    onTipChange,
    onSetSource,
    onBeginStroke,
    onStroke,
    onEndStroke,
    onCancelStroke,
  ]);

  return { layout, tipUv };
}
