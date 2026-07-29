'use client';

import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  Circle,
  Cloud,
  Droplets,
  Eraser,
  Image,
  Paintbrush,
  Pipette,
  Plus,
  Square,
  Trash2,
  User,
} from 'lucide-react';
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
import type { EditorCategory } from './editor-category-drawer';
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
  { id: 'colorRange', label: 'Color range', icon: Pipette },
  { id: 'luminanceRange', label: 'Luminance range', icon: Droplets },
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

const COMPONENT_KIND_LABELS: Record<MaskComponent['kind'], string> = {
  brush: 'Brush',
  linear: 'Linear',
  radial: 'Radial',
  colorRange: 'Color',
  luminanceRange: 'Luminance',
  subject: 'Subject',
  background: 'Background',
  sky: 'Sky',
};

function modeBadge(mode: MaskCombineMode): string {
  if (mode === 'subtract') return '−';
  if (mode === 'intersect') return '∩';
  return '+';
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  readonly label: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type='button'
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex size-10 cursor-pointer flex-col items-center justify-center rounded-md transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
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
  const needsCombine = Boolean(active && active.components.length > 0 && brush.combineMode === null);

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
    if (!editingId) return;
    const mask = masks.find((item) => item.id === editingId);
    if (mask) {
      onRenameMask(editingId, draftName);
      setEditingId(null);
      return;
    }
    if (!active) return;
    onRenameComponent(active.id, editingId, draftName);
    setEditingId(null);
  }

  function cancelRename() {
    skipRenameCommitRef.current = true;
    setEditingId(null);
  }

  function ensureMask() {
    if (active) return;
    flushSync(() => {
      onAddMask();
    });
  }

  function selectTool(tool: MaskToolKind) {
    ensureMask();
    onBrushChange({ tool, erase: tool === 'brush' ? brush.erase : false });
  }

  function selectAi(kind: AiMaskKind) {
    ensureMask();
    onApplyAiMask(kind);
  }

  function renderRenameInput() {
    return (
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
    );
  }

  const effectsCategory: EditorCategory = {
    id: 'effects',
    label: 'Effects',
    description: 'Clarity, texture, dehaze, Orton',
    badge:
      activeSettings &&
      (Math.abs(activeSettings.adjustments.clarity) > 0.001 ||
        Math.abs(activeSettings.adjustments.texture) > 0.001 ||
        Math.abs(activeSettings.adjustments.dehaze) > 0.001 ||
        Math.abs(activeSettings.ortonAmount) > 0.001)
        ? 'On'
        : null,
    content: activeSettings ? (
      <div className='space-y-7 md:space-y-4'>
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
    ) : null,
  };

  if (masks.length === 0) {
    return (
      <div className='space-y-4'>
        <div>
          <p className='text-xs font-semibold text-foreground'>Create new mask</p>
          <p className='mt-1 text-[11px] text-muted-foreground'>
            Start with an AI selection or draw one yourself.
          </p>
        </div>

        <div className='space-y-2'>
          <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Select</p>
          <div className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'>
            {AI_SELECTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type='button'
                  onClick={() => selectAi(item.id)}
                  className='flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                >
                  <Icon className='size-5' aria-hidden />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className='space-y-2'>
          <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Tools</p>
          <div className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'>
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type='button'
                  onClick={() => selectTool(tool.id)}
                  className='flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                >
                  <Icon className='size-5' aria-hidden />
                  {tool.label.replace(' range', '')}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <p className='text-xs font-semibold text-foreground'>Masks</p>
          <Button type='button' size='icon-sm' variant='secondary' onClick={onAddMask} aria-label='Create new mask' title='Create new mask'>
            <Plus className='size-4' />
          </Button>
        </div>

        <ul className='space-y-0.5 rounded-lg border border-border p-1'>
          {masks.map((mask) => {
            const selected = mask.id === activeMaskId;
            return (
              <li key={mask.id}>
                {editingId === mask.id ? (
                  <div className='px-1 py-0.5'>{renderRenameInput()}</div>
                ) : (
                  <div
                    className={cn(
                      'flex items-center gap-1 rounded-md px-1.5 py-1',
                      selected ? 'bg-muted' : 'hover:bg-muted/50'
                    )}
                  >
                    <button
                      type='button'
                      onClick={() => onSelectMask(mask.id)}
                      onDoubleClick={(event) => {
                        event.preventDefault();
                        startRename(mask.id, mask.name);
                      }}
                      className={cn(
                        'min-w-0 flex-1 cursor-pointer truncate text-left text-xs font-medium',
                        selected ? 'text-foreground' : 'text-muted-foreground'
                      )}
                    >
                      {mask.name}
                      {mask.components.length > 0 ? (
                        <span className='ml-1.5 font-normal text-muted-foreground'>({mask.components.length})</span>
                      ) : null}
                    </button>
                    <button
                      type='button'
                      className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-destructive'
                      aria-label={`Delete ${mask.name}`}
                      title='Delete mask'
                      onClick={() => onDeleteMask(mask.id)}
                    >
                      <Trash2 className='size-3.5' />
                    </button>
                  </div>
                )}

                {selected && mask.components.length > 0 ? (
                  <ul className='mb-1 ml-3 space-y-0.5 border-l border-border pl-2'>
                    {mask.components.map((component) => {
                      if (editingId === component.id) {
                        return (
                          <li key={component.id} className='py-0.5'>
                            {renderRenameInput()}
                          </li>
                        );
                      }
                      const componentSelected = component.id === activeComponentId;
                      return (
                        <li key={component.id}>
                          <div
                            className={cn(
                              'flex items-center gap-1 rounded-md px-1.5 py-1',
                              componentSelected ? 'bg-background shadow-sm' : 'hover:bg-muted/60'
                            )}
                          >
                            <button
                              type='button'
                              onClick={() => onSelectComponent(component.id)}
                              onDoubleClick={(event) => {
                                event.preventDefault();
                                startRename(component.id, component.name);
                              }}
                              className={cn(
                                'min-w-0 flex-1 cursor-pointer truncate text-left text-[11px]',
                                componentSelected ? 'text-foreground' : 'text-muted-foreground'
                              )}
                            >
                              <span className='mr-1.5 inline-block w-3 text-center font-semibold text-muted-foreground'>
                                {modeBadge(component.mode)}
                              </span>
                              {component.name || COMPONENT_KIND_LABELS[component.kind]}
                            </button>
                            <button
                              type='button'
                              className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive'
                              aria-label={`Delete ${component.name}`}
                              title='Delete component'
                              onClick={() => onDeleteComponent(mask.id, component.id)}
                            >
                              <Trash2 className='size-3' />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {active ? (
        <>
          {active.components.length > 0 ? (
            <div className='space-y-2'>
              <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Refine</p>
              <div className='flex gap-1 rounded-lg bg-muted p-1'>
                {COMBINE_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type='button'
                    onClick={() => onCombineModeChange(brush.combineMode === mode.id ? null : mode.id)}
                    className={cn(
                      'flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md text-[11px] font-semibold transition-colors duration-200',
                      brush.combineMode === mode.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              {needsCombine ? (
                <p className='text-[10px] text-muted-foreground'>Choose Add, Subtract, or Intersect before adding another selection.</p>
              ) : null}
            </div>
          ) : null}

          <div className='space-y-2'>
            <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Tools</p>
            <div className='space-y-1 rounded-lg bg-muted p-1'>
              <div className='flex flex-wrap justify-center gap-0.5'>
                {TOOLS.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <ToolButton
                      key={tool.id}
                      label={tool.label}
                      active={brush.tool === tool.id}
                      disabled={needsCombine}
                      onClick={() => selectTool(tool.id)}
                    >
                      <Icon className='size-4' aria-hidden />
                    </ToolButton>
                  );
                })}
              </div>
              <div className='flex flex-wrap justify-center gap-0.5 border-t border-border/60 pt-1'>
                {AI_SELECTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <ToolButton
                      key={item.id}
                      label={item.label}
                      disabled={needsCombine || aiMaskLoading}
                      onClick={() => selectAi(item.id)}
                    >
                      <Icon className='size-4' aria-hidden />
                    </ToolButton>
                  );
                })}
              </div>
            </div>
            {aiMaskError && !aiMaskLoading ? <p className='text-[10px] text-destructive'>{aiMaskError}</p> : null}
          </div>

          <div className='space-y-3 rounded-lg border border-border p-3'>
            <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Tool options</p>

            {brush.tool === 'brush' ? (
              <>
                <div className='flex gap-1'>
                  <button
                    type='button'
                    onClick={() => onBrushChange({ erase: false })}
                    className={cn(
                      'flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition-colors',
                      !brush.erase ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Paintbrush className='size-3.5' aria-hidden />
                    Paint
                  </button>
                  <button
                    type='button'
                    onClick={() => onBrushChange({ erase: true })}
                    className={cn(
                      'flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition-colors',
                      brush.erase ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Eraser className='size-3.5' aria-hidden />
                    Erase
                  </button>
                </div>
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
            ) : null}

            <SliderRow
              label='Feather'
              value={brush.feather}
              min={0}
              max={brush.tool === 'linear' ? Math.max(100, Math.ceil(brush.feather)) : 100}
              onChange={(v) => onBrushChange({ feather: v })}
              onCommit={(v) => onBrushChange({ feather: v })}
            />

            {brush.tool === 'linear' ? (
              <p className='text-[10px] text-muted-foreground'>Drag across the image for a soft linear falloff.</p>
            ) : null}
            {brush.tool === 'radial' ? (
              <p className='text-[10px] text-muted-foreground'>Drag from center to set the radial edge.</p>
            ) : null}
            {brush.tool === 'colorRange' ? (
              <p className='text-[10px] text-muted-foreground'>Click the image to sample a color.</p>
            ) : null}
            {brush.tool === 'luminanceRange' ? (
              <p className='text-[10px] text-muted-foreground'>Click the image to sample luminance.</p>
            ) : null}

            {activeComponent?.kind === 'colorRange' && activeComponent.colorRange ? (
              <SliderRow
                label='Range'
                value={activeComponent.colorRange.range}
                min={0}
                max={100}
                onChange={(v) => onSetColorRangeParams({ range: v })}
                onCommit={(v) => onSetColorRangeParams({ range: v }, { commit: true })}
              />
            ) : null}

            {activeComponent?.kind === 'luminanceRange' && activeComponent.luminanceRange ? (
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
            ) : null}
          </div>

          <div className='space-y-3'>
            <SliderRow
              label='Opacity'
              value={active.amount}
              min={0}
              max={100}
              defaultValue={100}
              onChange={(v) => onSetAmount(active.id, v)}
              onCommit={(v) => onSetAmount(active.id, v, { commit: true })}
            />
            <label className='flex min-h-9 cursor-pointer items-center gap-2 text-xs text-foreground'>
              <input
                type='checkbox'
                checked={active.invert}
                onChange={(event) => onSetInvert(active.id, event.target.checked)}
                className='size-4 accent-primary'
              />
              Invert
            </label>
          </div>

          {activeSettings ? (
            <div className='space-y-2'>
              <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Adjust</p>
              <AdjustStack
                adjustments={activeSettings.adjustments}
                curves={activeSettings.curves}
                colorGrading={activeSettings.colorGrading}
                hsl={activeSettings.hsl}
                extraCategories={[effectsCategory]}
                callbacks={{
                  onAdjustment: onSetAdjustment,
                  onCurves: onSetCurvePoints,
                  onColorWheel: onSetColorWheel,
                  onColorWheelLuminance: onSetColorWheelLuminance,
                  onColorGradingGlobal: onSetColorGradingGlobal,
                  onHsl: onSetHsl,
                }}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
