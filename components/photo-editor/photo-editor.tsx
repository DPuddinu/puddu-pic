'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePhotoEditor, type EditorMode } from '@/hooks/use-photo-editor';
import { EditorToolbar } from './editor-toolbar';
import { LightPanel } from './light-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
import { EffectsPanel } from './effects-panel';
import { CropPanel } from './crop-panel';
import { PresetsPanel } from './presets-panel';
import { CropOverlay, type CropRectPx } from './crop-overlay';
import { SaveDialog } from './save-dialog';

const MODE_TABS: { readonly value: EditorMode; readonly label: string }[] = [
  { value: 'adjust', label: 'Adjust' },
  { value: 'crop', label: 'Crop' },
  { value: 'effects', label: 'Effects' },
  { value: 'presets', label: 'Presets' },
];

interface PhotoEditorProps {
  readonly photoId: string;
  readonly galleryId?: string;
  readonly originalFilename?: string;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}

export function PhotoEditor({ photoId, galleryId, originalFilename, onClose, onSaved }: PhotoEditorProps) {
  const {
    loadState,
    errorMessage,
    mode,
    setMode,
    settings,
    beforeAfter,
    setBeforeAfter,
    previewCanvasRef,
    cropCanvasRef,
    cropSnapshotSize,
    rotatedSizeRatio,
    setAdjustment,
    setEffect,
    setColorWheel,
    setColorWheelLuminance,
    setColorGradingGlobal,
    setHsl,
    setCropRectNormalized,
    rotate90,
    setStraighten,
    setAspect,
    setConstrain,
    builtInPresets,
    customPresets,
    applyBuiltInPreset,
    applyCustomPreset,
    saveCurrentAsPreset,
    renamePreset,
    overwritePreset,
    deletePreset,
    undo,
    redo,
    canUndo,
    canRedo,
    resetAll,
    isDirty,
    isSaving,
    save,
    saveFilename,
    setSaveFilename,
  } = usePhotoEditor({ photoId, galleryId, originalFilename, onSaved });
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);

  function handleDiscard() {
    if (isDirty && !confirm('Discard your changes to this photo?')) return;
    onClose();
  }

  const onEscapeClose = useEffectEvent(() => {
    if (isDirty && !confirm('Discard your changes to this photo?')) return;
    onClose();
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (saveDialogOpen) return;
      event.preventDefault();
      onEscapeClose();
    }
    globalThis.addEventListener('keydown', onKeyDown);
    return () => globalThis.removeEventListener('keydown', onKeyDown);
  }, [saveDialogOpen]);

  async function handleSave() {
    await save(saveFilename);
    setSaveDialogOpen(false);
    onClose();
  }

  function handleCropRectChange(rect: CropRectPx) {
    if (!cropSnapshotSize) return;
    const { width, height } = cropSnapshotSize;
    if (width <= 0 || height <= 0) return;
    setCropRectNormalized({
      x: rect.x / width,
      y: rect.y / height,
      width: rect.width / width,
      height: rect.height / height,
    });
  }

  const cropInitialRectPx: CropRectPx | null = cropSnapshotSize
    ? {
        x: settings.crop.x * cropSnapshotSize.width,
        y: settings.crop.y * cropSnapshotSize.height,
        width: settings.crop.width * cropSnapshotSize.width,
        height: settings.crop.height * cropSnapshotSize.height,
      }
    : null;

  return (
    <div className='fixed inset-0 z-200 flex flex-col bg-background'>
      <EditorToolbar
        filename={saveFilename}
        canUndo={canUndo}
        canRedo={canRedo}
        beforeAfter={beforeAfter}
        isSaving={isSaving}
        onUndo={undo}
        onRedo={redo}
        onReset={resetAll}
        onBeforeAfterChange={setBeforeAfter}
        onDiscard={handleDiscard}
        onSaveClick={() => setSaveDialogOpen(true)}
      />

      <div className='flex flex-1 overflow-hidden'>
        <div className='relative flex flex-1 items-center justify-center overflow-hidden bg-black p-4'>
          {loadState === 'loading' && (
            <div className='absolute inset-0 flex items-center justify-center'>
              <Loader2 className='size-8 animate-spin text-white/70' />
            </div>
          )}

          {loadState === 'error' && <div className='max-w-sm text-center text-sm text-white/80'>{errorMessage}</div>}

          <canvas ref={previewCanvasRef} className={cn('max-h-full max-w-full', (loadState !== 'ready' || mode === 'crop') && 'hidden')} />

          <div
            className={cn(
              'relative',
              mode === 'crop' ? 'inline-flex max-h-full max-w-full' : 'pointer-events-none absolute size-px opacity-0'
            )}
            aria-hidden={mode !== 'crop'}
          >
            <canvas ref={cropCanvasRef} className='block max-h-full max-w-full' />
            {loadState === 'ready' && mode === 'crop' && cropSnapshotSize && cropInitialRectPx && (
              <div className='absolute inset-0'>
                <CropOverlay
                  snapshotWidth={cropSnapshotSize.width}
                  snapshotHeight={cropSnapshotSize.height}
                  rotatedSizeRatio={rotatedSizeRatio}
                  straighten={settings.crop.straighten}
                  aspect={settings.crop.aspect}
                  constrain={settings.crop.constrain}
                  initialRectPx={cropInitialRectPx}
                  onRectChange={handleCropRectChange}
                />
              </div>
            )}
          </div>
        </div>

        <aside className='w-80 shrink-0 overflow-y-auto border-l border-border bg-background p-4'>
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

          {mode === 'crop' && (
            <CropPanel
              aspect={settings.crop.aspect}
              straighten={settings.crop.straighten}
              constrain={settings.crop.constrain}
              onAspectChange={setAspect}
              onRotateLeft={() => rotate90(-1)}
              onRotateRight={() => rotate90(1)}
              onStraightenChange={(value) => setStraighten(value)}
              onStraightenCommit={(value) => setStraighten(value, { commit: true })}
              onConstrainChange={setConstrain}
              onApply={() => setMode('adjust')}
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
        </aside>
      </div>

      <SaveDialog
        open={saveDialogOpen}
        filename={saveFilename}
        isSaving={isSaving}
        onFilenameChange={setSaveFilename}
        onOpenChange={setSaveDialogOpen}
        onConfirm={handleSave}
      />
    </div>
  );
}
