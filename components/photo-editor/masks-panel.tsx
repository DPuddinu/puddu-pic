'use client';

import { useRef, useState } from 'react';
import { Circle, Cloud, Droplets, Image, Paintbrush, Pipette, Square, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BrushToolState, MaskToolKind } from '@/hooks/use-photo-editor';
import type {
  AdjustmentKey,
  AiMaskKind,
  ColorGradingGlobalKey,
  ColorWheelRegion,
  CurveChannel,
  CurvePoint,
  EditMask,
  HslBand,
  HslChannel,
  LocalAdjustSettings,
  MaskColorRange,
  MaskCombineMode,
  MaskComponent,
  MaskLuminanceRange,
} from '@/lib/photo-editor/types';
import { ADJUSTMENT_RANGES, EFFECT_RANGES } from '@/lib/photo-editor/types';
import { AdjustStack } from './adjust-stack';
import { SliderRow } from './slider-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface MasksPanelProps {
  readonly masks: readonly EditMask[];
  readonly activeMaskId: string | null;
  readonly activeComponentId: string | null;
  readonly activeSettings: LocalAdjustSettings | null;
  readonly brush: BrushToolState;
  readonly onSelectMask: (id: string) => void;
  readonly onSelectComponent: (id: string) => void;
  readonly onAddMask: () => void;
  readonly onDeleteMask: (id: string) => void;
  readonly onRenameMask: (id: string, name: string) => void;
  readonly onDeleteComponent: (maskId: string, componentId: string) => void;
  readonly onRenameComponent: (maskId: string, componentId: string, name: string) => void;
  readonly onSetInvert: (id: string, invert: boolean) => void;
  readonly onSetAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly onBrushChange: (patch: Partial<BrushToolState>) => void;
  readonly onCombineModeChange: (mode: MaskCombineMode | null) => void;
  readonly onApplyAiMask: (kind: AiMaskKind) => void;
  readonly onSetColorRangeParams: (patch: Partial<MaskColorRange>, opts?: { commit?: boolean }) => void;
  readonly onSetLuminanceRangeParams: (patch: Partial<MaskLuminanceRange>, opts?: { commit?: boolean }) => void;
  readonly aiMaskLoading: boolean;
  readonly aiMaskError: string | null;
  readonly onSetAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly onSetOrtonAmount: (value: number, opts?: { commit?: boolean }) => void;
}

const TOOLS: {
  readonly id: MaskToolKind;
  readonly label: string;
  readonly icon: typeof Paintbrush;
}[] = [
  { id: 'brush', label: 'Brush', icon: Paintbrush },
  { id: 'linear', label: 'Linear', icon: Square },
  { id: 'radial', label: 'Radial', icon: Circle },
  { id: 'colorRange', label: 'Color', icon: Pipette },
  { id: 'luminanceRange', label: 'Luma', icon: Droplets },
];

const COMBINE_MODES: { readonly id: MaskCombineMode; readonly label: string }[] = [
  { id: 'add', label: 'Add' },
  { id: 'subtract', label: 'Subtract' },
  { id: 'intersect', label: 'Intersect' },
];

const AI_SELECTS: {
  readonly id: AiMaskKind;
  readonly label: string;
  readonly icon: typeof User;
}[] = [
  { id: 'subject', label: 'Subject', icon: User },
  { id: 'background', label: 'Background', icon: Image },
  { id: 'sky', label: 'Sky', icon: Cloud },
];

function modeBadge(mode: MaskCombineMode): string {
  if (mode === 'subtract') return '−';
  if (mode === 'intersect') return '∩';
  return '+';
}

export function MasksPanel({
  masks,
  activeMaskId,
  activeComponentId,
  activeSettings,
  brush,
  onSelectMask,
  onSelectComponent,
  onAddMask,
  onDeleteMask,
  onRenameMask,
  onDeleteComponent,
  onRenameComponent,
  onSetInvert,
  onSetAmount,
  onBrushChange,
  onCombineModeChange,
  onApplyAiMask,
  onSetColorRangeParams,
  onSetLuminanceRangeParams,
  aiMaskLoading,
  aiMaskError,
  onSetAdjustment,
  onSetColorWheel,
  onSetColorWheelLuminance,
  onSetColorGradingGlobal,
  onSetHsl,
  onSetCurvePoints,
  onSetOrtonAmount,
}: MasksPanelProps) {
  const active = masks.find((mask) => mask.id === activeMaskId) ?? null;
  const activeComponent = active?.components.find((component) => component.id === activeComponentId) ?? null;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const skipRenameCommitRef = useRef(false);

  function startRename(id: string, name: string) {
    skipRenameCommitRef.current = false;
    setEditingId(id);
    setDraftName(name);
  }

  function commitRename() {
    if (skipRenameCommitRef.current) {
      skipRenameCommitRef.current = false;
      return;
    }
    if (!editingId || !active) return;
    if (editingId === active.id) {
      onRenameMask(editingId, draftName);
    } else {
      onRenameComponent(active.id, editingId, draftName);
    }
    setEditingId(null);
  }

  function cancelRename() {
    skipRenameCommitRef.current = true;
    setEditingId(null);
  }

  function renderRenameInput() {
    return (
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
    );
  }

  function renderComponentRow(component: MaskComponent) {
    if (editingId === component.id) return <li key={component.id}>{renderRenameInput()}</li>;

    return (
      <li key={component.id}>
        <div
          className={cn(
            'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs',
            component.id === activeComponentId ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'
          )}
        >
          <button
            type='button'
            onClick={() => onSelectComponent(component.id)}
            onDoubleClick={(event) => {
              event.preventDefault();
              startRename(component.id, component.name);
            }}
            className='min-w-0 flex-1 cursor-pointer truncate text-left'
          >
            <span className='mr-1.5 inline-block w-3 text-center font-semibold text-muted-foreground'>
              {modeBadge(component.mode)}
            </span>
            {component.name}
          </button>
          <button
            type='button'
            className='shrink-0 cursor-pointer text-muted-foreground hover:text-destructive'
            onClick={() => active && onDeleteComponent(active.id, component.id)}
          >
            Delete
          </button>
        </div>
      </li>
    );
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
                  renderRenameInput()
                ) : (
                  <div
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs',
                      mask.id === activeMaskId ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'
                    )}
                  >
                    <button
                      type='button'
                      onClick={() => onSelectMask(mask.id)}
                      onDoubleClick={(event) => {
                        event.preventDefault();
                        startRename(mask.id, mask.name);
                      }}
                      className='min-w-0 flex-1 cursor-pointer truncate text-left'
                    >
                      {mask.name}
                    </button>
                    <button
                      type='button'
                      className='shrink-0 cursor-pointer text-muted-foreground hover:text-destructive'
                      onClick={() => onDeleteMask(mask.id)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {active && (
        <>
          <div className='space-y-2'>
            <p className='text-xs font-semibold text-foreground'>Components</p>
            {active.components.length === 0 ? (
              <p className='text-xs text-muted-foreground'>Paint or place a gradient to create the first component.</p>
            ) : (
              <ul className='space-y-1'>{active.components.map(renderComponentRow)}</ul>
            )}
          </div>

          <div className='space-y-2'>
            <p className='text-xs font-semibold text-foreground'>Combine</p>
            <div className='flex gap-1 rounded-md bg-muted p-1'>
              {COMBINE_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type='button'
                  disabled={active.components.length === 0}
                  onClick={() =>
                    onCombineModeChange(brush.combineMode === mode.id ? null : mode.id)
                  }
                  className={cn(
                    'flex flex-1 cursor-pointer items-center justify-center rounded-sm py-1 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                    brush.combineMode === mode.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className='space-y-7 md:space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Tool</p>
            <div className='space-y-1 rounded-md bg-muted p-1'>
              <div className='flex gap-1'>
                {TOOLS.slice(0, 3).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type='button'
                      onClick={() => onBrushChange({ tool: tool.id, erase: tool.id === 'brush' ? brush.erase : false })}
                      className={cn(
                        'flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-sm py-1 text-[10px] font-semibold transition-colors',
                        brush.tool === tool.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className='size-3.5 shrink-0' aria-hidden />
                      {tool.label}
                    </button>
                  );
                })}
              </div>
              <div className='flex gap-1'>
                {TOOLS.slice(3).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type='button'
                      onClick={() => onBrushChange({ tool: tool.id, erase: false })}
                      className={cn(
                        'flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-sm py-1 text-[10px] font-semibold transition-colors',
                        brush.tool === tool.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className='size-3.5 shrink-0' aria-hidden />
                      {tool.label}
                    </button>
                  );
                })}
              </div>
              <div className='flex gap-1'>
                {AI_SELECTS.map((item) => {
                  const Icon = item.icon;
                  const needsCombine = active.components.length > 0 && brush.combineMode === null;
                  return (
                    <button
                      key={item.id}
                      type='button'
                      disabled={!active || needsCombine}
                      onClick={() => onApplyAiMask(item.id)}
                      className={cn(
                        'flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-sm py-1 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                        'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className='size-3.5 shrink-0' aria-hidden />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {aiMaskError && !aiMaskLoading && (
              <p className='text-[10px] text-destructive'>{aiMaskError}</p>
            )}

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
                Click and drag: full effect at the start line, zero at the end line, linear falloff between. Invert flips the selection.
              </p>
            )}
            {brush.tool === 'radial' && (
              <p className='text-[10px] text-muted-foreground'>Drag from center to the outer edge. Feather softens the rim.</p>
            )}
            {brush.tool === 'colorRange' && (
              <p className='text-[10px] text-muted-foreground'>Click the image to sample a color. Feather softens the color match edge.</p>
            )}
            {brush.tool === 'luminanceRange' && (
              <p className='text-[10px] text-muted-foreground'>Click the image to sample luminance. Feather softens the band edges.</p>
            )}

            {activeComponent?.kind === 'colorRange' && activeComponent.colorRange && (
              <SliderRow
                label='Range'
                value={activeComponent.colorRange.range}
                min={0}
                max={100}
                onChange={(v) => onSetColorRangeParams({ range: v })}
                onCommit={(v) => onSetColorRangeParams({ range: v }, { commit: true })}
              />
            )}

            {activeComponent?.kind === 'luminanceRange' && activeComponent.luminanceRange && (
              <>
                <SliderRow
                  label='Min'
                  value={activeComponent.luminanceRange.min}
                  min={0}
                  max={100}
                  onChange={(v) => onSetLuminanceRangeParams({ min: v })}
                  onCommit={(v) => onSetLuminanceRangeParams({ min: v }, { commit: true })}
                />
                <SliderRow
                  label='Max'
                  value={activeComponent.luminanceRange.max}
                  min={0}
                  max={100}
                  onChange={(v) => onSetLuminanceRangeParams({ max: v })}
                  onCommit={(v) => onSetLuminanceRangeParams({ max: v }, { commit: true })}
                />
              </>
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
              <AdjustStack
                titlePrefix='Local '
                adjustments={activeSettings.adjustments}
                curves={activeSettings.curves}
                colorGrading={activeSettings.colorGrading}
                hsl={activeSettings.hsl}
                callbacks={{
                  onAdjustment: onSetAdjustment,
                  onCurves: onSetCurvePoints,
                  onColorWheel: onSetColorWheel,
                  onColorWheelLuminance: onSetColorWheelLuminance,
                  onColorGradingGlobal: onSetColorGradingGlobal,
                  onHsl: onSetHsl,
                }}
              />
              <div className='h-px bg-border' />
              <div className='space-y-3'>
                <p className='text-xs font-semibold text-foreground'>Local Effects</p>
                <SliderRow
                  label='Clarity'
                  value={activeSettings.adjustments.clarity}
                  min={ADJUSTMENT_RANGES.clarity[0]}
                  max={ADJUSTMENT_RANGES.clarity[1]}
                  onChange={(v) => onSetAdjustment('clarity', v)}
                  onCommit={(v) => onSetAdjustment('clarity', v, { commit: true })}
                />
                <SliderRow
                  label='Texture'
                  value={activeSettings.adjustments.texture}
                  min={ADJUSTMENT_RANGES.texture[0]}
                  max={ADJUSTMENT_RANGES.texture[1]}
                  onChange={(v) => onSetAdjustment('texture', v)}
                  onCommit={(v) => onSetAdjustment('texture', v, { commit: true })}
                />
                <SliderRow
                  label='Dehaze'
                  value={activeSettings.adjustments.dehaze}
                  min={ADJUSTMENT_RANGES.dehaze[0]}
                  max={ADJUSTMENT_RANGES.dehaze[1]}
                  onChange={(v) => onSetAdjustment('dehaze', v)}
                  onCommit={(v) => onSetAdjustment('dehaze', v, { commit: true })}
                />
                <SliderRow
                  label='Orton Effect'
                  value={activeSettings.ortonAmount}
                  min={EFFECT_RANGES.ortonAmount[0]}
                  max={EFFECT_RANGES.ortonAmount[1]}
                  onChange={(v) => onSetOrtonAmount(v)}
                  onCommit={(v) => onSetOrtonAmount(v, { commit: true })}
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
