'use client';

import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { BrushToolState, MaskToolKind } from '@/hooks/use-photo-editor';
import type {
  AdjustmentKey,
  ColorGradingGlobalKey,
  ColorWheelRegion,
  CurveChannel,
  CurvePoint,
  EditMask,
  HslBand,
  HslChannel,
  LocalAdjustSettings,
} from '@/lib/photo-editor/types';
import { LightPanel } from './light-panel';
import { CurvesPanel } from './curves-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
import { SliderRow } from './slider-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface MasksPanelProps {
  readonly masks: readonly EditMask[];
  readonly activeMaskId: string | null;
  readonly activeSettings: LocalAdjustSettings | null;
  readonly brush: BrushToolState;
  readonly onSelectMask: (id: string) => void;
  readonly onAddMask: () => void;
  readonly onDeleteMask: (id: string) => void;
  readonly onRenameMask: (id: string, name: string) => void;
  readonly onSetInvert: (id: string, invert: boolean) => void;
  readonly onSetAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly onBrushChange: (patch: Partial<BrushToolState>) => void;
  readonly onSetAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly onSetOrtonAmount: (value: number, opts?: { commit?: boolean }) => void;
}

const TOOLS: { readonly id: MaskToolKind; readonly label: string }[] = [
  { id: 'brush', label: 'Brush' },
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
];

export function MasksPanel({
  masks,
  activeMaskId,
  activeSettings,
  brush,
  onSelectMask,
  onAddMask,
  onDeleteMask,
  onRenameMask,
  onSetInvert,
  onSetAmount,
  onBrushChange,
  onSetAdjustment,
  onSetColorWheel,
  onSetColorWheelLuminance,
  onSetColorGradingGlobal,
  onSetHsl,
  onSetCurvePoints,
  onSetOrtonAmount,
}: MasksPanelProps) {
  const active = masks.find((mask) => mask.id === activeMaskId) ?? null;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const skipRenameCommitRef = useRef(false);

  function startRename(mask: EditMask) {
    skipRenameCommitRef.current = false;
    setEditingId(mask.id);
    setDraftName(mask.name);
  }

  function commitRename() {
    if (skipRenameCommitRef.current) {
      skipRenameCommitRef.current = false;
      return;
    }
    if (!editingId) return;
    onRenameMask(editingId, draftName);
    setEditingId(null);
  }

  function cancelRename() {
    skipRenameCommitRef.current = true;
    setEditingId(null);
  }

  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <p className='text-xs font-semibold text-foreground'>Masks</p>
          <Button type='button' size='sm' variant='secondary' onClick={onAddMask}>
            Add
          </Button>
        </div>
        {masks.length === 0 ? (
          <p className='text-xs text-muted-foreground'>Add a mask, then paint or place a gradient on the image.</p>
        ) : (
          <ul className='space-y-1'>
            {masks.map((mask) => (
              <li key={mask.id}>
                {editingId === mask.id ? (
                  <div className='flex items-center gap-2 rounded-md bg-muted px-2 py-1'>
                    <Input
                      autoFocus
                      value={draftName}
                      onChange={(event) => setDraftName(event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitRename();
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelRename();
                        }
                      }}
                      className='h-7 text-xs'
                    />
                  </div>
                ) : (
                  <button
                    type='button'
                    onClick={() => onSelectMask(mask.id)}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      startRename(mask);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs',
                      mask.id === activeMaskId ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'
                    )}
                  >
                    <span>{mask.name}</span>
                    <span
                      role='button'
                      tabIndex={0}
                      className='text-muted-foreground hover:text-destructive'
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteMask(mask.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          onDeleteMask(mask.id);
                        }
                      }}
                    >
                      Delete
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {active && (
        <>
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Tool</p>
            <div className='flex gap-1 rounded-md bg-muted p-1'>
              {TOOLS.map((tool) => (
                <button
                  key={tool.id}
                  type='button'
                  onClick={() => onBrushChange({ tool: tool.id, erase: tool.id === 'brush' ? brush.erase : false })}
                  className={cn(
                    'flex-1 rounded-sm py-1 text-[10px] font-semibold transition-colors',
                    brush.tool === tool.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tool.label}
                </button>
              ))}
            </div>

            {brush.tool === 'brush' && (
              <>
                <SliderRow
                  label='Size'
                  value={brush.size}
                  min={1}
                  max={100}
                  onChange={(v) => onBrushChange({ size: v })}
                  onCommit={(v) => onBrushChange({ size: v })}
                />
                <SliderRow
                  label='Flow'
                  value={brush.flow}
                  min={1}
                  max={100}
                  onChange={(v) => onBrushChange({ flow: v })}
                  onCommit={(v) => onBrushChange({ flow: v })}
                />
              </>
            )}

            <SliderRow
              label='Feather'
              value={brush.feather}
              min={0}
              max={brush.tool === 'linear' ? Math.max(100, Math.ceil(brush.feather)) : 100}
              onChange={(v) => onBrushChange({ feather: v })}
              onCommit={(v) => onBrushChange({ feather: v })}
            />

            {brush.tool === 'brush' && (
              <Button
                type='button'
                size='sm'
                variant={brush.erase ? 'default' : 'secondary'}
                onClick={() => onBrushChange({ erase: !brush.erase })}
              >
                {brush.erase ? 'Erase' : 'Paint'}
              </Button>
            )}

            {brush.tool === 'linear' && (
              <p className='text-[10px] text-muted-foreground'>
                Click and drag to set the line angle. Full strength at the solid line, fading toward the dotted line, then holding that strength past it.
              </p>
            )}
            {brush.tool === 'radial' && (
              <p className='text-[10px] text-muted-foreground'>Drag from center to the outer edge. Feather softens the rim.</p>
            )}
          </div>

          <div className='h-px bg-border' />

          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Mask</p>
            <SliderRow
              label='Opacity'
              value={active.amount}
              min={0}
              max={100}
              defaultValue={100}
              onChange={(v) => onSetAmount(active.id, v)}
              onCommit={(v) => onSetAmount(active.id, v, { commit: true })}
            />
            <label className='flex items-center gap-2 text-xs text-foreground'>
              <input
                type='checkbox'
                checked={active.invert}
                onChange={(event) => onSetInvert(active.id, event.target.checked)}
              />
              Invert
            </label>
          </div>

          {activeSettings && (
            <>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Light</p>
                <LightPanel
                  adjustments={activeSettings.adjustments}
                  onChange={(key, value) => onSetAdjustment(key, value)}
                  onCommit={(key, value) => onSetAdjustment(key, value, { commit: true })}
                />
              </div>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Curves</p>
                <CurvesPanel
                  curves={activeSettings.curves}
                  onChange={(channel, points) => onSetCurvePoints(channel, points)}
                  onCommit={(channel, points) => onSetCurvePoints(channel, points, { commit: true })}
                />
              </div>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Color</p>
                <ColorPanel
                  adjustments={activeSettings.adjustments}
                  onChange={(key, value) => onSetAdjustment(key, value)}
                  onCommit={(key, value) => onSetAdjustment(key, value, { commit: true })}
                />
              </div>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Effects</p>
                <SliderRow
                  label='Dehaze'
                  value={activeSettings.adjustments.dehaze}
                  min={-100}
                  max={100}
                  onChange={(v) => onSetAdjustment('dehaze', v)}
                  onCommit={(v) => onSetAdjustment('dehaze', v, { commit: true })}
                />
                <SliderRow
                  label='Orton Effect'
                  value={activeSettings.ortonAmount}
                  min={0}
                  max={100}
                  onChange={(v) => onSetOrtonAmount(v)}
                  onCommit={(v) => onSetOrtonAmount(v, { commit: true })}
                />
              </div>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Color Grading</p>
                <ColorGradingPanel
                  colorGrading={activeSettings.colorGrading}
                  onWheelChange={(region, hue, saturation) => onSetColorWheel(region, hue, saturation)}
                  onWheelCommit={(region, hue, saturation) => onSetColorWheel(region, hue, saturation, { commit: true })}
                  onLuminanceChange={(region, value) => onSetColorWheelLuminance(region, value)}
                  onLuminanceCommit={(region, value) => onSetColorWheelLuminance(region, value, { commit: true })}
                  onGlobalChange={(key, value) => onSetColorGradingGlobal(key, value)}
                  onGlobalCommit={(key, value) => onSetColorGradingGlobal(key, value, { commit: true })}
                />
              </div>
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local HSL</p>
                <HslPanel
                  hsl={activeSettings.hsl}
                  onChange={(band, channel, value) => onSetHsl(band, channel, value)}
                  onCommit={(band, channel, value) => onSetHsl(band, channel, value, { commit: true })}
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
