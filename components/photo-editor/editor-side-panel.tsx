'use client';

import type { BrushToolState, EditorMode, RetouchToolState } from '@/hooks/use-photo-editor';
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
  MaskColorRange,
  MaskCombineMode,
  MaskLuminanceRange,
  PhotoEditSettings,
} from '@/lib/photo-editor/types';
import type { BuiltInPreset } from '@/lib/photo-editor/presets';
import type { HistoryEntry } from '@/lib/photo-editor/history';
import type { CustomPreset } from '@/actions/photo-presets';
import type { PhotoEditSnapshot } from '@/actions/photo-edits';
import { AdjustStack } from './adjust-stack';
import { EffectsPanel } from './effects-panel';
import { PresetsPanel } from './presets-panel';
import { MasksPanel } from './masks-panel';
import { HistoryPanel } from './history-panel';
import { SegmentedControl } from './segmented-control';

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
  readonly addMask: () => string;
  readonly deleteMask: (id: string) => void;
  readonly renameMask: (id: string, name: string) => void;
  readonly deleteMaskComponent: (maskId: string, componentId: string) => void;
  readonly renameMaskComponent: (maskId: string, componentId: string, name: string) => void;
  readonly setMaskInvert: (id: string, invert: boolean) => void;
  readonly setMaskAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly setBrush: (patch: Partial<BrushToolState>) => void;
  readonly setCombineMode: (mode: MaskCombineMode | null) => void;
  readonly applyAiMask: (kind: AiMaskKind, maskId?: string) => void;
  readonly setColorRangeParams: (patch: Partial<MaskColorRange>, opts?: { commit?: boolean }) => void;
  readonly setLuminanceRangeParams: (patch: Partial<MaskLuminanceRange>, opts?: { commit?: boolean }) => void;
  readonly aiMaskLoading: boolean;
  readonly aiMaskError: string | null;
  readonly setMaskAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorWheel: (region: ColorWheelRegion, hue: number, saturation: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
  readonly setMaskCurvePoints: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly setMaskOrtonAmount: (value: number, opts?: { commit?: boolean }) => void;
  readonly retouchTool: RetouchToolState;
  readonly setRetouchTool: (patch: Partial<RetouchToolState>) => void;
  readonly retouchPreparing: boolean;
  readonly prepareRetouch: () => void;
  readonly clearRetouch: () => void;
  readonly builtInPresets: readonly BuiltInPreset[];
  readonly customPresets: readonly CustomPreset[];
  readonly favoritePresetIds: readonly string[];
  readonly applyBuiltInPreset: (id: string) => void;
  readonly applyCustomPreset: (preset: CustomPreset) => void;
  readonly saveCurrentAsPreset: (name: string) => Promise<unknown>;
  readonly renamePreset: (id: string, name: string) => Promise<unknown>;
  readonly overwritePreset: (id: string) => Promise<unknown>;
  readonly toggleFavoritePreset: (id: string) => Promise<unknown>;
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
  setColorRangeParams,
  setLuminanceRangeParams,
  aiMaskLoading,
  aiMaskError,
  setMaskAdjustment,
  setMaskColorWheel,
  setMaskColorWheelLuminance,
  setMaskColorGradingGlobal,
  setMaskHsl,
  setMaskCurvePoints,
  setMaskOrtonAmount,
  retouchTool,
  setRetouchTool,
  retouchPreparing,
  prepareRetouch,
  clearRetouch,
  builtInPresets,
  customPresets,
  favoritePresetIds,
  applyBuiltInPreset,
  applyCustomPreset,
  saveCurrentAsPreset,
  renamePreset,
  overwritePreset,
  toggleFavoritePreset,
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
      <SegmentedControl
        className='mb-4 flex-wrap'
        buttonClassName='min-w-0 px-1 py-1.5 text-[11px] font-medium'
        options={MODE_TABS}
        value={mode}
        onChange={setMode}
      />

      {mode === 'adjust' && (
        <AdjustStack
          adjustments={settings.adjustments}
          curves={settings.curves}
          colorGrading={settings.colorGrading}
          hsl={settings.hsl}
          callbacks={{
            onAdjustment: setAdjustment,
            onCurves: setCurvePoints,
            onColorWheel: setColorWheel,
            onColorWheelLuminance: setColorWheelLuminance,
            onColorGradingGlobal: setColorGradingGlobal,
            onHsl: setHsl,
          }}
        />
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
          onSetColorRangeParams={setColorRangeParams}
          onSetLuminanceRangeParams={setLuminanceRangeParams}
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
          hasRetouch={settings.retouch !== null}
          retouchTool={retouchTool}
          retouchPreparing={retouchPreparing}
          onAdjustmentChange={(key, value) => setAdjustment(key, value)}
          onAdjustmentCommit={(key, value) => setAdjustment(key, value, { commit: true })}
          onEffectChange={(key, value) => setEffect(key, value)}
          onEffectCommit={(key, value) => setEffect(key, value, { commit: true })}
          onRetouchToolChange={setRetouchTool}
          onPrepareRetouch={prepareRetouch}
          onClearRetouch={clearRetouch}
        />
      )}

      {mode === 'presets' && (
        <PresetsPanel
          builtInPresets={builtInPresets}
          customPresets={customPresets}
          favoritePresetIds={favoritePresetIds}
          onApplyBuiltIn={applyBuiltInPreset}
          onApplyCustom={applyCustomPreset}
          onSaveCurrentAsPreset={saveCurrentAsPreset}
          onRenamePreset={renamePreset}
          onOverwritePreset={overwritePreset}
          onToggleFavorite={toggleFavoritePreset}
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
