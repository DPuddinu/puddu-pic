'use client';

import { useRetouchPaintInteraction } from '@/hooks/use-retouch-paint-interaction';
import type { RetouchToolState } from '@/hooks/use-photo-editor';

interface RetouchPaintOverlayProps {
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

export function RetouchPaintOverlay({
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
}: RetouchPaintOverlayProps) {
  const { layout } = useRetouchPaintInteraction({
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
  });

  if (!enabled || !layout) return null;

  const brushPx =
    tipUv && layout
      ? Math.max(4, tool.size * (layout.width / Math.max(1, tool.workingWidth || 1024)))
      : 0;
  const tipLeft = tipUv ? layout.left + tipUv.x * layout.width : null;
  const tipTop = tipUv ? layout.top + tipUv.y * layout.height : null;
  const sourceLeft = tool.sourceUv ? layout.left + tool.sourceUv.x * layout.width : null;
  const sourceTop = tool.sourceUv ? layout.top + tool.sourceUv.y * layout.height : null;

  return (
    <div className='pointer-events-none absolute inset-0 z-20'>
      {tipLeft !== null && tipTop !== null ? (
        <div
          className='absolute rounded-full border border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]'
          style={{
            left: tipLeft - brushPx / 2,
            top: tipTop - brushPx / 2,
            width: brushPx,
            height: brushPx,
          }}
        />
      ) : null}
      {sourceLeft !== null && sourceTop !== null ? (
        <div
          className='absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-300 bg-sky-400/40'
          style={{ left: sourceLeft, top: sourceTop }}
        />
      ) : null}
    </div>
  );
}
