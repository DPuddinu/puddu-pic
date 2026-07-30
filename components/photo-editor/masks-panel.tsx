'use client';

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
import { MaskActiveControls } from './mask-active-controls';
import { MasksEmptyCreate } from './masks-empty-create';
import { MasksList } from './masks-list';

interface MasksPanelProps {
  readonly masks: readonly EditMask[];
  readonly activeMaskId: string | null;
  readonly activeComponentId: string | null;
  readonly activeSettings: LocalAdjustSettings | null;
  readonly brush: BrushToolState;
  readonly onSelectMask: (id: string) => void;
  readonly onSelectComponent: (id: string) => void;
  readonly onAddMask: () => string;
  readonly onDeleteMask: (id: string) => void;
  readonly onRenameMask: (id: string, name: string) => void;
  readonly onDeleteComponent: (maskId: string, componentId: string) => void;
  readonly onRenameComponent: (maskId: string, componentId: string, name: string) => void;
  readonly onSetInvert: (id: string, invert: boolean) => void;
  readonly onSetAmount: (id: string, amount: number, opts?: { commit?: boolean }) => void;
  readonly onBrushChange: (patch: Partial<BrushToolState>) => void;
  readonly onCombineModeChange: (mode: MaskCombineMode | null) => void;
  readonly onApplyAiMask: (kind: AiMaskKind, maskId?: string) => void;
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
  const activeIndex = active ? masks.findIndex((mask) => mask.id === active.id) : -1;
  const priorMaskHasComponents =
    activeIndex > 0 && masks.slice(0, activeIndex).some((mask) => mask.components.length > 0);
  const showRefine = Boolean(active && (active.components.length > 0 || priorMaskHasComponents));
  const needsCombine = Boolean(
    active &&
      (active.components.length > 0
        ? brush.combineMode === null
        : priorMaskHasComponents && !active.combineWithPrevious && brush.combineMode === null)
  );

  function ensureMask(): string {
    if (active) return active.id;
    return onAddMask();
  }

  function selectTool(tool: MaskToolKind) {
    ensureMask();
    onBrushChange({ tool, erase: tool === 'brush' ? brush.erase : false });
  }

  function selectAi(kind: AiMaskKind) {
    const maskId = ensureMask();
    onApplyAiMask(kind, maskId);
  }

  if (masks.length === 0) {
    return <MasksEmptyCreate onSelectAi={selectAi} onSelectTool={selectTool} />;
  }

  return (
    <div className='space-y-4'>
      <MasksList
        masks={masks}
        activeMaskId={activeMaskId}
        activeComponentId={activeComponentId}
        onSelectMask={onSelectMask}
        onSelectComponent={onSelectComponent}
        onAddMask={onAddMask}
        onDeleteMask={onDeleteMask}
        onRenameMask={onRenameMask}
        onDeleteComponent={onDeleteComponent}
        onRenameComponent={onRenameComponent}
      />

      {active ? (
        <MaskActiveControls
          active={active}
          activeSettings={activeSettings}
          brush={brush}
          needsCombine={needsCombine}
          showRefine={showRefine}
          aiMaskLoading={aiMaskLoading}
          aiMaskError={aiMaskError}
          onBrushChange={onBrushChange}
          onCombineModeChange={onCombineModeChange}
          onSelectTool={selectTool}
          onSelectAi={selectAi}
          onSetColorRangeParams={onSetColorRangeParams}
          onSetLuminanceRangeParams={onSetLuminanceRangeParams}
          onSetInvert={onSetInvert}
          onSetAmount={onSetAmount}
          onSetAdjustment={onSetAdjustment}
          onSetColorWheel={onSetColorWheel}
          onSetColorWheelLuminance={onSetColorWheelLuminance}
          onSetColorGradingGlobal={onSetColorGradingGlobal}
          onSetHsl={onSetHsl}
          onSetCurvePoints={onSetCurvePoints}
          onSetOrtonAmount={onSetOrtonAmount}
          activeComponentId={activeComponentId}
        />
      ) : null}
    </div>
  );
}
