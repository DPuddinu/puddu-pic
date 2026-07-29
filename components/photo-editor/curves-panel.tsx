'use client';

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { clamp01 } from '@/lib/math';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

const CURVES_HEIGHT_KEY = 'puddu_pic_curves_height';
const CURVES_HEIGHT_DEFAULT = 176;
const CURVES_HEIGHT_MIN = 120;
const CURVES_HEIGHT_MAX = 420;
const CURVE_VALUE_MAX = 255;

function toCurveDisplay(value: number): number {
  return Math.round(clamp01(value) * CURVE_VALUE_MAX);
}

function fromCurveDisplay(value: number): number {
  return clamp01(value / CURVE_VALUE_MAX);
}

function clampCurvesHeight(value: number): number {
  return Math.min(CURVES_HEIGHT_MAX, Math.max(CURVES_HEIGHT_MIN, value));
}

function readStoredCurvesHeight(): number {
  if (typeof window === 'undefined') return CURVES_HEIGHT_DEFAULT;
  const raw = window.localStorage.getItem(CURVES_HEIGHT_KEY);
  if (raw === null) return CURVES_HEIGHT_DEFAULT;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return CURVES_HEIGHT_DEFAULT;
  return clampCurvesHeight(parsed);
}

function writeStoredCurvesHeight(height: number): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CURVES_HEIGHT_KEY, String(clampCurvesHeight(height)));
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
    const minX = i === 0 ? 0 : points[i - 1]!.x + 0.01;
    const maxX = i === points.length - 1 ? 1 : points[i + 1]!.x - 0.01;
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
  const [height, setHeight] = useState(readStoredCurvesHeight);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [draftIn, setDraftIn] = useState('');
  const [draftOut, setDraftOut] = useState('');
  const areaRef = useRef<HTMLDivElement | null>(null);
  const dragIndexRef = useRef<number | null>(null);
  const pointsRef = useRef(curves[channel]);
  const resizeStartRef = useRef<{ y: number; height: number } | null>(null);
  const editingAxisRef = useRef<'in' | 'out' | null>(null);

  const points = curves[channel];
  if (selectedIndex !== null && selectedIndex >= points.length) {
    setSelectedIndex(null);
  }
  const selectedPoint = selectedIndex !== null ? points[selectedIndex] : undefined;
  useEffect(() => {
    pointsRef.current = points;
  }, [points]);
  useEffect(() => {
    if (!selectedPoint || editingAxisRef.current === 'in') return;
    setDraftIn(String(toCurveDisplay(selectedPoint.x)));
  }, [selectedPoint, selectedPoint?.x]);
  useEffect(() => {
    if (!selectedPoint || editingAxisRef.current === 'out') return;
    setDraftOut(String(toCurveDisplay(selectedPoint.y)));
  }, [selectedPoint, selectedPoint?.y]);
  const pathPoints = sampleCurvePath(points, 48);
  const pathD = pathPoints.map((point, i) => `${i === 0 ? 'M' : 'L'} ${point.x} ${1 - point.y}`).join(' ');
  const stroke = CHANNEL_STROKE[channel];

  function applySelectedAxis(axis: 'in' | 'out', raw: string, commit: boolean) {
    if (selectedIndex === null) return false;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return false;
    const clamped = Math.min(CURVE_VALUE_MAX, Math.max(0, Math.round(parsed)));
    const current = pointsRef.current[selectedIndex];
    if (!current) return false;
    const nextPoint =
      axis === 'in'
        ? { x: fromCurveDisplay(clamped), y: current.y }
        : { x: current.x, y: fromCurveDisplay(clamped) };
    const nextPoints = movePoint(pointsRef.current, selectedIndex, nextPoint);
    pointsRef.current = nextPoints;
    const applied = nextPoints[selectedIndex];
    if (applied) {
      if (axis === 'in') setDraftIn(String(toCurveDisplay(applied.x)));
      else setDraftOut(String(toCurveDisplay(applied.y)));
    }
    if (commit) onCommit(channel, nextPoints);
    else onChange(channel, nextPoints);
    return true;
  }

  function syncDraftFromPoint(axis: 'in' | 'out') {
    if (selectedIndex === null) return;
    const point = pointsRef.current[selectedIndex];
    if (!point) return;
    if (axis === 'in') setDraftIn(String(toCurveDisplay(point.x)));
    else setDraftOut(String(toCurveDisplay(point.y)));
  }

  function handleValueKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.currentTarget.blur();
  }

  function updateFromEvent(event: PointerEvent | ReactPointerEvent, commit: boolean) {
    const el = areaRef.current;
    const dragIndex = dragIndexRef.current;
    if (!el || dragIndex === null) return;
    const nextPoint = pointerToCurvePoint(event.clientX, event.clientY, el.getBoundingClientRect());
    const nextPoints = movePoint(pointsRef.current, dragIndex, nextPoint);
    pointsRef.current = nextPoints;
    if (commit) onCommit(channel, nextPoints);
    else onChange(channel, nextPoints);
  }

  function beginDrag(index: number, pointerId: number, captureTarget: Element) {
    dragIndexRef.current = index;
    setSelectedIndex(index);
    captureTarget.setPointerCapture(pointerId);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const el = areaRef.current;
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
    pointsRef.current = nextPoints;
    beginDrag(index, event.pointerId, event.currentTarget);
  }

  function handleHandlePointerDown(event: ReactPointerEvent<HTMLSpanElement>, index: number) {
    event.preventDefault();
    event.stopPropagation();
    const el = areaRef.current;
    if (!el) return;
    pointsRef.current = points;
    beginDrag(index, event.pointerId, el);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragIndexRef.current === null) return;
    updateFromEvent(event, false);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragIndexRef.current === null) return;
    updateFromEvent(event, true);
    dragIndexRef.current = null;
  }

  function handleDoubleClick(event: ReactPointerEvent<HTMLDivElement>) {
    const el = areaRef.current;
    if (!el) return;
    const target = pointerToCurvePoint(event.clientX, event.clientY, el.getBoundingClientRect());
    const index = nearestPointIndex(points, target, 0.08);
    if (index <= 0 || index >= points.length - 1) return;
    const nextPoints = clampCurvePoints(points.filter((_, i) => i !== index));
    setSelectedIndex((current) => {
      if (current === index) return null;
      if (current !== null && current > index) return current - 1;
      return current;
    });
    onCommit(channel, nextPoints);
  }

  function handleReset() {
    setSelectedIndex(null);
    onCommit(channel, defaultCurvesSettings()[channel]);
  }

  function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    resizeStartRef.current = { y: event.clientY, height };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = resizeStartRef.current;
    if (!start) return;
    setHeight(clampCurvesHeight(start.height + (event.clientY - start.y)));
  }

  function handleResizePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!resizeStartRef.current) return;
    const nextHeight = clampCurvesHeight(resizeStartRef.current.height + (event.clientY - resizeStartRef.current.y));
    resizeStartRef.current = null;
    setHeight(nextHeight);
    writeStoredCurvesHeight(nextHeight);
  }

  return (
    <div className='space-y-2'>
      <div className='flex items-center gap-1'>
        {CURVE_CHANNELS.map((value) => (
          <button
            key={value}
            type='button'
            onClick={() => {
              setChannel(value);
              setSelectedIndex(null);
            }}
            className={cn(
              'flex-1 cursor-pointer rounded-sm py-1 text-[10px] font-medium transition-colors',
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

      <div className='w-full rounded-md border border-border bg-muted/30 p-1.5'>
        <div
          ref={areaRef}
          style={{ height }}
          className='relative z-10 w-full touch-none select-none overflow-visible'
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
        >
          <svg viewBox='0 0 1 1' preserveAspectRatio='none' className='pointer-events-none size-full'>
            <rect width='1' height='1' className='fill-background' />
            <line x1='0.25' y1='0' x2='0.25' y2='1' className='stroke-border' strokeWidth='0.005' />
            <line x1='0.5' y1='0' x2='0.5' y2='1' className='stroke-border' strokeWidth='0.005' />
            <line x1='0.75' y1='0' x2='0.75' y2='1' className='stroke-border' strokeWidth='0.005' />
            <line x1='0' y1='0.25' x2='1' y2='0.25' className='stroke-border' strokeWidth='0.005' />
            <line x1='0' y1='0.5' x2='1' y2='0.5' className='stroke-border' strokeWidth='0.005' />
            <line x1='0' y1='0.75' x2='1' y2='0.75' className='stroke-border' strokeWidth='0.005' />
            <line x1='0' y1='1' x2='1' y2='0' className='stroke-muted-foreground/30' strokeWidth='0.008' strokeDasharray='0.02 0.02' />
            <path d={pathD} fill='none' stroke={stroke} strokeWidth='0.02' />
          </svg>
          {points.map((point, i) => {
            const selected = i === selectedIndex;
            const isCurrent = stroke === 'currentColor';
            return (
              <span
                key={`${point.x}-${point.y}-${i}`}
                aria-hidden
                onPointerDown={(event) => handleHandlePointerDown(event, i)}
                className={cn(
                  'absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 active:cursor-grabbing',
                  selected ? 'size-3.5' : 'size-3 bg-background',
                  isCurrent && 'border-current',
                  selected && isCurrent && 'bg-current'
                )}
                style={{
                  left: `${point.x * 100}%`,
                  top: `${(1 - point.y) * 100}%`,
                  ...(isCurrent
                    ? null
                    : {
                        borderColor: stroke,
                        backgroundColor: selected ? stroke : undefined,
                      }),
                }}
              />
            );
          })}
        </div>
        <div
          role='separator'
          aria-orientation='horizontal'
          aria-label='Resize curves'
          className='flex h-3 cursor-ns-resize touch-none items-center justify-center'
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
        >
          <div className='h-0.5 w-8 rounded-full bg-border' />
        </div>
      </div>

      {selectedPoint ? (
        <div className='grid grid-cols-2 gap-2'>
          <label className='flex items-center gap-2 text-[10px] text-muted-foreground'>
            <span className='shrink-0'>In</span>
            <Input
              type='number'
              inputMode='numeric'
              min={0}
              max={CURVE_VALUE_MAX}
              step={1}
              value={draftIn}
              onFocus={() => {
                editingAxisRef.current = 'in';
              }}
              onChange={(event) => {
                setDraftIn(event.target.value);
                applySelectedAxis('in', event.target.value, false);
              }}
              onBlur={(event) => {
                editingAxisRef.current = null;
                if (!applySelectedAxis('in', event.target.value, true)) syncDraftFromPoint('in');
              }}
              onKeyDown={handleValueKeyDown}
              className='h-7 px-2 text-xs tabular-nums'
              aria-label='Curve input'
            />
          </label>
          <label className='flex items-center gap-2 text-[10px] text-muted-foreground'>
            <span className='shrink-0'>Out</span>
            <Input
              type='number'
              inputMode='numeric'
              min={0}
              max={CURVE_VALUE_MAX}
              step={1}
              value={draftOut}
              onFocus={() => {
                editingAxisRef.current = 'out';
              }}
              onChange={(event) => {
                setDraftOut(event.target.value);
                applySelectedAxis('out', event.target.value, false);
              }}
              onBlur={(event) => {
                editingAxisRef.current = null;
                if (!applySelectedAxis('out', event.target.value, true)) syncDraftFromPoint('out');
              }}
              onKeyDown={handleValueKeyDown}
              className='h-7 px-2 text-xs tabular-nums'
              aria-label='Curve output'
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}
