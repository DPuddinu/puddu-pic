'use client';

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CURVE_CHANNELS, CURVE_CHANNEL_LABELS, isIdentityCurve, sampleCurvePath } from '@/lib/photo-editor/curves';
import { clampCurvePoints, defaultCurvesSettings, type CurveChannel, type CurvePoint, type CurvesSettings } from '@/lib/photo-editor/types';

interface CurvesPanelProps {
  readonly curves: CurvesSettings;
  readonly onChange: (channel: CurveChannel, points: readonly CurvePoint[]) => void;
  readonly onCommit: (channel: CurveChannel, points: readonly CurvePoint[]) => void;
}

const CHANNEL_STROKE: Record<CurveChannel, string> = {
  rgb: 'currentColor',
  r: '#ef4444',
  g: '#22c55e',
  b: '#3b82f6',
};

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function pointerToCurvePoint(clientX: number, clientY: number, rect: DOMRect): CurvePoint {
  return {
    x: clamp01((clientX - rect.left) / rect.width),
    y: clamp01(1 - (clientY - rect.top) / rect.height),
  };
}

function nearestPointIndex(points: readonly CurvePoint[], target: CurvePoint, threshold = 0.06): number {
  let bestIndex = -1;
  let bestDist = threshold;
  for (let i = 0; i < points.length; i++) {
    const point = points[i]!;
    const dist = Math.hypot(point.x - target.x, point.y - target.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

function movePoint(points: readonly CurvePoint[], index: number, next: CurvePoint): readonly CurvePoint[] {
  const updated = points.map((point, i) => {
    if (i !== index) return point;
    if (i === 0) return { x: 0, y: clamp01(next.y) };
    if (i === points.length - 1) return { x: 1, y: clamp01(next.y) };
    const minX = points[i - 1]!.x + 0.01;
    const maxX = points[i + 1]!.x - 0.01;
    return { x: clamp01(Math.min(maxX, Math.max(minX, next.x))), y: clamp01(next.y) };
  });
  return clampCurvePoints(updated);
}

function insertPoint(points: readonly CurvePoint[], next: CurvePoint): { points: readonly CurvePoint[]; index: number } {
  const clamped = clampCurvePoints([...points, next]);
  const index = clamped.findIndex((point) => Math.abs(point.x - next.x) < 1e-3 && Math.abs(point.y - next.y) < 1e-3);
  return { points: clamped, index: index >= 0 ? index : Math.max(1, clamped.length - 2) };
}

export function CurvesPanel({ curves, onChange, onCommit }: CurvesPanelProps) {
  const [channel, setChannel] = useState<CurveChannel>('rgb');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIndexRef = useRef<number | null>(null);
  const pointsRef = useRef(curves[channel]);

  const points = curves[channel];
  pointsRef.current = points;
  const pathPoints = sampleCurvePath(points, 48);
  const pathD = pathPoints.map((point, i) => `${i === 0 ? 'M' : 'L'} ${point.x} ${1 - point.y}`).join(' ');

  function updateFromEvent(event: PointerEvent | ReactPointerEvent, commit: boolean) {
    const el = svgRef.current;
    const dragIndex = dragIndexRef.current;
    if (!el || dragIndex === null) return;
    const nextPoint = pointerToCurvePoint(event.clientX, event.clientY, el.getBoundingClientRect());
    const nextPoints = movePoint(pointsRef.current, dragIndex, nextPoint);
    pointsRef.current = nextPoints;
    if (commit) onCommit(channel, nextPoints);
    else onChange(channel, nextPoints);
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    event.preventDefault();
    const el = svgRef.current;
    if (!el) return;
    const target = pointerToCurvePoint(event.clientX, event.clientY, el.getBoundingClientRect());
    let index = nearestPointIndex(points, target);
    let nextPoints = points;
    if (index < 0) {
      const inserted = insertPoint(points, target);
      nextPoints = inserted.points;
      index = inserted.index;
      onChange(channel, nextPoints);
    }
    dragIndexRef.current = index;
    pointsRef.current = nextPoints;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragIndexRef.current === null) return;
    updateFromEvent(event, false);
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragIndexRef.current === null) return;
    updateFromEvent(event, true);
    dragIndexRef.current = null;
  }

  function handleDoubleClick(event: ReactPointerEvent<SVGSVGElement>) {
    const el = svgRef.current;
    if (!el) return;
    const target = pointerToCurvePoint(event.clientX, event.clientY, el.getBoundingClientRect());
    const index = nearestPointIndex(points, target, 0.08);
    if (index <= 0 || index >= points.length - 1) return;
    const nextPoints = clampCurvePoints(points.filter((_, i) => i !== index));
    onCommit(channel, nextPoints);
  }

  function handleReset() {
    onCommit(channel, defaultCurvesSettings()[channel]);
  }

  return (
    <div className='space-y-2'>
      <div className='flex items-center gap-1'>
        {CURVE_CHANNELS.map((value) => (
          <button
            key={value}
            type='button'
            onClick={() => setChannel(value)}
            className={cn(
              'flex-1 rounded-sm py-1 text-[10px] font-medium transition-colors',
              channel === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {CURVE_CHANNEL_LABELS[value]}
          </button>
        ))}
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          onClick={handleReset}
          disabled={isIdentityCurve(points)}
          title='Reset curve'
          aria-label='Reset curve'
        >
          <RotateCcw className='size-3.5' />
        </Button>
      </div>

      <div className='mx-auto w-full max-w-44 rounded-md border border-border bg-muted/30 p-1.5'>
        <svg
          ref={svgRef}
          viewBox='0 0 1 1'
          className='aspect-square w-full touch-none select-none'
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
        >
          <rect width='1' height='1' className='fill-background' />
          <line x1='0.25' y1='0' x2='0.25' y2='1' className='stroke-border' strokeWidth='0.005' />
          <line x1='0.5' y1='0' x2='0.5' y2='1' className='stroke-border' strokeWidth='0.005' />
          <line x1='0.75' y1='0' x2='0.75' y2='1' className='stroke-border' strokeWidth='0.005' />
          <line x1='0' y1='0.25' x2='1' y2='0.25' className='stroke-border' strokeWidth='0.005' />
          <line x1='0' y1='0.5' x2='1' y2='0.5' className='stroke-border' strokeWidth='0.005' />
          <line x1='0' y1='0.75' x2='1' y2='0.75' className='stroke-border' strokeWidth='0.005' />
          <line x1='0' y1='1' x2='1' y2='0' className='stroke-muted-foreground/30' strokeWidth='0.008' strokeDasharray='0.02 0.02' />
          <path d={pathD} fill='none' stroke={CHANNEL_STROKE[channel]} strokeWidth='0.02' />
          {points.map((point, index) => (
            <circle
              key={`${index}-${point.x}-${point.y}`}
              cx={point.x}
              cy={1 - point.y}
              r='0.035'
              className='fill-background stroke-foreground'
              strokeWidth='0.015'
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
