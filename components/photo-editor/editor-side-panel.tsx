'use client';

import { cn } from '@/lib/utils';
import type { BrushToolState, EditorMode } from '@/hooks/use-photo-editor';
import type {
  AdjustmentKey,
  AiMaskKind,
  ColorGradingGlobalKey,
  ColorWheelRegion,
  CurveChannel,
  CurvePoint,
  EditMask,
  EffectSliderKey,
  HslBand,
  HslChannel,
  LocalAdjustSettings,
  MaskCombineMode,
  PhotoEditSettings,
} from '@/lib/photo-editor/types';
import type { BuiltInPreset } from '@/lib/photo-editor/presets';
import type { HistoryEntry } from '@/lib/photo-editor/history';
import type { CustomPreset } from '@/actions/photo-presets';
import type { PhotoEditSnapshot } from '@/actions/photo-edits';
import { LightPanel } from './light-panel';
import { CurvesPanel } from './curves-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
import { EffectsPanel } from './effects-panel';
import { PresetsPanel } from './presets-panel';
import { MasksPanel } from './masks-panel';
import { HistoryPanel } from './history-panel';

const MODE_TABS: { readonly value: EditorMode; readonly label: string }[] = [
  { value: 'adjust', label: 'Adjust' },
  { value: 'masks', label: 'Masks' },
  { value: 'effects', label: 'Effects' },
  { value: 'presets', label: 'Presets' },
  { value: 'history', label: 'History' },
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
  readonly masks: readonly EditMask[];
  readonly activeMaskId: string | null;
  readonly activeComponentId: string | null;
  readonly activeMaskSettings: LocalAdjustSettings | null;
  readonly brush: BrushToolState;
  readonly setActiveMaskId: (id: string) => void;
  readonly setActiveComponentId: (id: string) => void;
  readonly addMask: () => void;
  readonly deleteMask: (id: string) => void;
  readonly renameMask: (id: string, name: string) => void;
  readonly deleteMaskComponent: (maskId: string, componentId: string) => void;
  readonly renameMaskComponent: (maskId: string, componentId: string, name: string) => void;
  readonly setMaskInvert: (id: string, invert: boolean) => void;
  readonly setMaskAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly setBrush: (patch: Partial<BrushToolState>) => void;
  readonly setCombineMode: (mode: MaskCombineMode | null) => void;
  readonly applyAiMask: (kind: AiMaskKind) => void;
  readonly aiMaskLoading: boolean;
  readonly aiMaskError: string | null;
  readonly setMaskAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly setMaskOrtonAmount: (value: number, opts?: { commit?: boolean }) => void;
  readonly builtInPresets: readonly BuiltInPreset[];
  readonly customPresets: readonly CustomPreset[];
  readonly applyBuiltInPreset: (id: string) => void;
  readonly applyCustomPreset: (preset: CustomPreset) => void;
  readonly saveCurrentAsPreset: (name: string) => Promise<unknown>;
  readonly renamePreset: (id: string, name: string) => Promise<unknown>;
  readonly overwritePreset: (id: string) => Promise<unknown>;
  readonly deletePreset: (id: string) => Promise<unknown>;
  readonly historyEntries: readonly HistoryEntry[];
  readonly activeHistoryIndex: number;
  readonly jumpToHistory: (index: number) => void;
  readonly snapshots: readonly PhotoEditSnapshot[];
  readonly createSnapshot: (name: string) => Promise<unknown>;
  readonly renameSnapshot: (id: string, name: string) => Promise<unknown>;
  readonly deleteSnapshot: (id: string) => Promise<unknown>;
  readonly restoreSnapshot: (snapshot: PhotoEditSnapshot) => void;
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
  masks,
  activeMaskId,
  activeComponentId,
  activeMaskSettings,
  brush,
  setActiveMaskId,
  setActiveComponentId,
  addMask,
  deleteMask,
  renameMask,
  deleteMaskComponent,
  renameMaskComponent,
  setMaskInvert,
  setMaskAmount,
  setBrush,
  setCombineMode,
  applyAiMask,
  aiMaskLoading,
  aiMaskError,
  setMaskAdjustment,
  setMaskColorWheel,
  setMaskColorWheelLuminance,
  setMaskColorGradingGlobal,
  setMaskHsl,
  setMaskCurvePoints,
  setMaskOrtonAmount,
  builtInPresets,
  customPresets,
  applyBuiltInPreset,
  applyCustomPreset,
  saveCurrentAsPreset,
  renamePreset,
  overwritePreset,
  deletePreset,
  historyEntries,
  activeHistoryIndex,
  jumpToHistory,
  snapshots,
  createSnapshot,
  renameSnapshot,
  deleteSnapshot,
  restoreSnapshot,
}: EditorSidePanelProps) {
  return (
    <>
      <div className='mb-4 flex flex-wrap gap-1 rounded-md bg-muted p-1'>
        {MODE_TABS.map((tab) => (
          <button
            key={tab.value}
            type='button'
            onClick={() => setMode(tab.value)}
            className={cn(
              'min-w-0 flex-1 cursor-pointer rounded-sm px-1 py-1.5 text-[11px] font-medium transition-colors',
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

      {mode === 'masks' && (
        <MasksPanel
          masks={masks}
          activeMaskId={activeMaskId}
          activeComponentId={activeComponentId}
          activeSettings={activeMaskSettings}
          brush={brush}
          onSelectMask={setActiveMaskId}
          onSelectComponent={setActiveComponentId}
          onAddMask={addMask}
          onDeleteMask={deleteMask}
          onRenameMask={renameMask}
          onDeleteComponent={deleteMaskComponent}
          onRenameComponent={renameMaskComponent}
          onSetInvert={setMaskInvert}
          onSetAmount={setMaskAmount}
          onBrushChange={setBrush}
          onCombineModeChange={setCombineMode}
          onApplyAiMask={applyAiMask}
          aiMaskLoading={aiMaskLoading}
          aiMaskError={aiMaskError}
          onSetAdjustment={setMaskAdjustment}
          onSetColorWheel={setMaskColorWheel}
          onSetColorWheelLuminance={setMaskColorWheelLuminance}
          onSetColorGradingGlobal={setMaskColorGradingGlobal}
          onSetHsl={setMaskHsl}
          onSetCurvePoints={setMaskCurvePoints}
          onSetOrtonAmount={setMaskOrtonAmount}
        />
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

      {mode === 'history' && (
        <HistoryPanel
          historyEntries={historyEntries}
          activeHistoryIndex={activeHistoryIndex}
          onJumpToHistory={jumpToHistory}
          snapshots={snapshots}
          onCreateSnapshot={createSnapshot}
          onRenameSnapshot={renameSnapshot}
          onDeleteSnapshot={deleteSnapshot}
          onRestoreSnapshot={restoreSnapshot}
        />
      )}
    </>
  );
}
