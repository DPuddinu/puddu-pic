'use client';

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
  MaskLuminanceRange,
} from '@/lib/photo-editor/types';
import { ADJUSTMENT_RANGES, EFFECT_RANGES } from '@/lib/photo-editor/types';
import { AdjustStack } from './adjust-stack';
import type { EditorCategory } from './editor-category-drawer';
import { SliderRow } from './slider-row';
import { AI_SELECTS, COMBINE_MODES, TOOLS } from './masks-panel-constants';
import { MaskToolButton } from './mask-tool-button';
import { MaskToolOptions } from './mask-tool-options';

interface MaskActiveControlsProps {
  readonly active: EditMask;
  readonly activeSettings: LocalAdjustSettings | null;
  readonly brush: BrushToolState;
  readonly needsCombine: boolean;
  readonly aiMaskLoading: boolean;
  readonly aiMaskError: string | null;
  readonly onBrushChange: (patch: Partial<BrushToolState>) => void;
  readonly onCombineModeChange: (mode: MaskCombineMode | null) => void;
  readonly onSelectTool: (tool: MaskToolKind) => void;
  readonly onSelectAi: (kind: AiMaskKind) => void;
  readonly onSetColorRangeParams: (patch: Partial<MaskColorRange>, opts?: { commit?: boolean }) => void;
  readonly onSetLuminanceRangeParams: (patch: Partial<MaskLuminanceRange>, opts?: { commit?: boolean }) => void;
  readonly onSetInvert: (id: string, invert: boolean) => void;
  readonly onSetAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly onSetAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly onSetCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly onSetOrtonAmount: (value: number, opts?: { commit?: boolean }) => void;
  readonly activeComponentId: string | null;
}

export function MaskActiveControls({
  active,
  activeSettings,
  brush,
  needsCombine,
  aiMaskLoading,
  aiMaskError,
  onBrushChange,
  onCombineModeChange,
  onSelectTool,
  onSelectAi,
  onSetColorRangeParams,
  onSetLuminanceRangeParams,
  onSetInvert,
  onSetAmount,
  onSetAdjustment,
  onSetColorWheel,
  onSetColorWheelLuminance,
  onSetColorGradingGlobal,
  onSetHsl,
  onSetCurvePoints,
  onSetOrtonAmount,
  activeComponentId,
}: MaskActiveControlsProps) {
  const activeComponent = active.components.find((component) => component.id === activeComponentId) ?? null;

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

  return (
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
                <MaskToolButton
                  key={tool.id}
                  label={tool.label}
                  active={brush.tool === tool.id}
                  disabled={needsCombine}
                  onClick={() => onSelectTool(tool.id)}
                >
                  <Icon className='size-4' aria-hidden />
                </MaskToolButton>
              );
            })}
          </div>
          <div className='flex flex-wrap justify-center gap-0.5 border-t border-border/60 pt-1'>
            {AI_SELECTS.map((item) => {
              const Icon = item.icon;
              return (
                <MaskToolButton
                  key={item.id}
                  label={item.label}
                  disabled={needsCombine || aiMaskLoading}
                  onClick={() => onSelectAi(item.id)}
                >
                  <Icon className='size-4' aria-hidden />
                </MaskToolButton>
              );
            })}
          </div>
        </div>
        {aiMaskError && !aiMaskLoading ? <p className='text-[10px] text-destructive'>{aiMaskError}</p> : null}
      </div>

      <MaskToolOptions
        brush={brush}
        activeComponent={activeComponent}
        onBrushChange={onBrushChange}
        onSetColorRangeParams={onSetColorRangeParams}
        onSetLuminanceRangeParams={onSetLuminanceRangeParams}
      />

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
  );
}
