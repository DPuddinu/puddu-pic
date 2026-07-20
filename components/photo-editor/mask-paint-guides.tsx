'use client';

import type { LineSegment } from '@/lib/photo-editor/mask-paint-guides';

interface MaskBrushGuideProps {
  readonly tipLeft: number;
  readonly tipTop: number;
  readonly brushRadiusPx: number;
  readonly innerRadiusPx: number;
  readonly featherT: number;
}

export function MaskBrushGuide({
  tipLeft,
  tipTop,
  brushRadiusPx,
  innerRadiusPx,
  featherT,
}: MaskBrushGuideProps) {
  return (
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
  );
}

interface MaskLinearGuideProps {
  readonly solidLine: LineSegment;
  readonly midLine: LineSegment | null;
  readonly featherLine: LineSegment | null;
}

export function MaskLinearGuide({ solidLine, midLine, featherLine }: MaskLinearGuideProps) {
  return (
    <svg className='pointer-events-none absolute inset-0 size-full overflow-hidden'>
      <line
        x1={solidLine.x1}
        y1={solidLine.y1}
        x2={solidLine.x2}
        y2={solidLine.y2}
        stroke='rgba(255,255,255,0.95)'
        strokeWidth={2}
      />
      {midLine && (
        <line
          x1={midLine.x1}
          y1={midLine.y1}
          x2={midLine.x2}
          y2={midLine.y2}
          stroke='rgba(255,255,255,0.55)'
          strokeWidth={1}
        />
      )}
      {featherLine && (
        <line
          x1={featherLine.x1}
          y1={featherLine.y1}
          x2={featherLine.x2}
          y2={featherLine.y2}
          stroke='rgba(255,255,255,0.85)'
          strokeWidth={1.5}
        />
      )}
    </svg>
  );
}

interface MaskRadialGuideProps {
  readonly originLeft: number;
  readonly originTop: number;
  readonly radialRadiusPx: number;
  readonly radialInnerPx: number;
  readonly featherT: number;
}

export function MaskRadialGuide({
  originLeft,
  originTop,
  radialRadiusPx,
  radialInnerPx,
  featherT,
}: MaskRadialGuideProps) {
  return (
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
  );
}
