'use client';

import type { BrushToolState } from '@/hooks/use-photo-editor';
import { useMaskPaintInteraction } from '@/hooks/use-mask-paint-interaction';
import { MaskBrushGuide, MaskLinearGuide, MaskRadialGuide } from '@/components/photo-editor/mask-paint-guides';
import { infiniteLineThrough, linearFeatherOffsetPx } from '@/lib/photo-editor/mask-paint-guides';

interface MaskPaintOverlayProps {
  readonly enabled: boolean;
  readonly showGuides: boolean;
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

const ROTATE_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='none' stroke='%23000' stroke-width='2.5' d='M20 12a8 8 0 1 1-2.3-5.5'/%3E%3Cpath fill='%23000' d='M20 4v6h-6'/%3E%3Cpath fill='none' stroke='%23fff' stroke-width='1.2' d='M20 12a8 8 0 1 1-2.3-5.5'/%3E%3Cpath fill='%23fff' d='M20 4v6h-6'/%3E%3C/svg%3E\") 12 12, grab";

function getPaintCursor(
  hoverKind: string | null,
  tool: BrushToolState['tool'],
  featherCursor: string
): string {
  if (hoverKind === 'rotate') return ROTATE_CURSOR;
  if (hoverKind === 'feather') return featherCursor;
  if (hoverKind === 'move') return 'move';
  if (tool === 'linear' || tool === 'colorRange' || tool === 'luminanceRange') return 'crosshair';
  return 'default';
}

export function MaskPaintOverlay({
  enabled,
  showGuides,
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
}: MaskPaintOverlayProps) {
  const {
    layout,
    hoverKind,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerLeave,
  } = useMaskPaintInteraction({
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
  });

  if (!enabled) return null;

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
  const featherOffsetPx = layout ? linearFeatherOffsetPx(brush.feather, layout.width, layout.height) : 0;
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
  const midLine =
    solidLine && featherOffsetPx > 1
      ? infiniteLineThrough(
          originLeft + falloffDirX * featherOffsetPx * 0.5,
          originTop + falloffDirY * featherOffsetPx * 0.5,
          falloffDirX,
          falloffDirY,
          lineSpan
        )
      : null;
  const showLinearGuide = Boolean(showGuides && layout && brush.tool === 'linear' && paintOriginUv && displayTip);

  const featherCursor = Math.abs(falloffDirX) > Math.abs(falloffDirY) ? 'ew-resize' : 'ns-resize';
  const cursorStyle = getPaintCursor(hoverKind, brush.tool, featherCursor);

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
      {showGuides && layout && brush.tool === 'brush' && displayTip && (
        <MaskBrushGuide
          tipLeft={tipLeft}
          tipTop={tipTop}
          brushRadiusPx={brushRadiusPx}
          innerRadiusPx={innerRadiusPx}
          featherT={featherT}
        />
      )}

      {showLinearGuide && solidLine && (
        <MaskLinearGuide solidLine={solidLine} midLine={midLine} featherLine={featherLine} />
      )}

      {showGuides && layout && brush.tool === 'radial' && paintOriginUv && displayTip && radialRadiusPx > 0.5 && (
        <MaskRadialGuide
          originLeft={originLeft}
          originTop={originTop}
          radialRadiusPx={radialRadiusPx}
          radialInnerPx={radialInnerPx}
          featherT={featherT}
        />
      )}
    </div>
  );
}
