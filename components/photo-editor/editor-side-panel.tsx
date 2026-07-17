'use client';

import { cn } from '@/lib/utils';
import type { EditorMode } from '@/hooks/use-photo-editor';
import type {
  AdjustmentKey,
  ColorGradingGlobalKey,
  ColorWheelRegion,
  CurveChannel,
  CurvePoint,
  EffectSliderKey,
  HslBand,
  HslChannel,
  PhotoEditSettings,
} from '@/lib/photo-editor/types';
import type { BuiltInPreset } from '@/lib/photo-editor/presets';
import type { CustomPreset } from '@/actions/photo-presets';
import { LightPanel } from './light-panel';
import { CurvesPanel } from './curves-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
import { EffectsPanel } from './effects-panel';
import { PresetsPanel } from './presets-panel';

const MODE_TABS: { readonly value: EditorMode; readonly label: string }[] = [
  { value: 'adjust', label: 'Adjust' },
  { value: 'effects', label: 'Effects' },
  { value: 'presets', label: 'Presets' },
];

interface EditorSidePanelProps {
  readonly mode: EditorMode;
  readonly setMode: (mode: EditorMode) => void;
  readonly settings: PhotoEditSettings;
  readonly setAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setEffect: (key: EffectSliderKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly setColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly setColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly setCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly builtInPresets: readonly BuiltInPreset[];
  readonly customPresets: readonly CustomPreset[];
  readonly applyBuiltInPreset: (id: string) => void;
  readonly applyCustomPreset: (preset: CustomPreset) => void;
  readonly saveCurrentAsPreset: (name: string) => Promise<unknown>;
  readonly renamePreset: (id: string, name: string) => Promise<unknown>;
  readonly overwritePreset: (id: string) => Promise<unknown>;
  readonly deletePreset: (id: string) => Promise<unknown>;
}

export function EditorSidePanel({
  mode,
  setMode,
  settings,
  setAdjustment,
  setEffect,
  setColorWheel,
  setColorWheelLuminance,
  setColorGradingGlobal,
  setHsl,
  setCurvePoints,
  builtInPresets,
  customPresets,
  applyBuiltInPreset,
  applyCustomPreset,
  saveCurrentAsPreset,
  renamePreset,
  overwritePreset,
  deletePreset,
}: EditorSidePanelProps) {
  return (
    <>
      <div className='mb-4 flex gap-1 rounded-md bg-muted p-1'>
        {MODE_TABS.map((tab) => (
          <button
            key={tab.value}
            type='button'
            onClick={() => setMode(tab.value)}
            className={cn(
              'flex-1 rounded-sm py-1.5 text-xs font-medium transition-colors',
              mode === tab.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode === 'adjust' && (
        <div className='space-y-5'>
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Light</p>
            <LightPanel
              adjustments={settings.adjustments}
              onChange={(key, value) => setAdjustment(key, value)}
              onCommit={(key, value) => setAdjustment(key, value, { commit: true })}
            />
          </div>
          <div className='h-px bg-border' />
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Curves</p>
            <CurvesPanel
              curves={settings.curves}
              onChange={(channel, points) => setCurvePoints(channel, points)}
              onCommit={(channel, points) => setCurvePoints(channel, points, { commit: true })}
            />
          </div>
          <div className='h-px bg-border' />
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Color</p>
            <ColorPanel
              adjustments={settings.adjustments}
              onChange={(key, value) => setAdjustment(key, value)}
              onCommit={(key, value) => setAdjustment(key, value, { commit: true })}
            />
          </div>
          <div className='h-px bg-border' />
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>Color Grading</p>
            <ColorGradingPanel
              colorGrading={settings.colorGrading}
              onWheelChange={(region, hue, saturation) => setColorWheel(region, hue, saturation)}
              onWheelCommit={(region, hue, saturation) => setColorWheel(region, hue, saturation, { commit: true })}
              onLuminanceChange={(region, value) => setColorWheelLuminance(region, value)}
              onLuminanceCommit={(region, value) => setColorWheelLuminance(region, value, { commit: true })}
              onGlobalChange={(key, value) => setColorGradingGlobal(key, value)}
              onGlobalCommit={(key, value) => setColorGradingGlobal(key, value, { commit: true })}
            />
          </div>
          <div className='h-px bg-border' />
          <div className='space-y-3'>
            <p className='text-xs font-semibold text-foreground'>HSL</p>
            <HslPanel
              hsl={settings.hsl}
              onChange={(band, channel, value) => setHsl(band, channel, value)}
              onCommit={(band, channel, value) => setHsl(band, channel, value, { commit: true })}
            />
          </div>
        </div>
      )}

      {mode === 'effects' && (
        <EffectsPanel
          adjustments={settings.adjustments}
          effects={settings.effects}
          onAdjustmentChange={(key, value) => setAdjustment(key, value)}
          onAdjustmentCommit={(key, value) => setAdjustment(key, value, { commit: true })}
          onEffectChange={(key, value) => setEffect(key, value)}
          onEffectCommit={(key, value) => setEffect(key, value, { commit: true })}
        />
      )}

      {mode === 'presets' && (
        <PresetsPanel
          builtInPresets={builtInPresets}
          customPresets={customPresets}
          onApplyBuiltIn={applyBuiltInPreset}
          onApplyCustom={applyCustomPreset}
          onSaveCurrentAsPreset={saveCurrentAsPreset}
          onRenamePreset={renamePreset}
          onOverwritePreset={overwritePreset}
          onDeletePreset={deletePreset}
        />
      )}
    </>
  );
}
