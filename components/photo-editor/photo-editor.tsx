'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePhotoEditor } from '@/hooks/use-photo-editor';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModalSlideZoom } from '@/hooks/use-modal-slide-zoom';
import { EditorToolbar } from './editor-toolbar';
import { EditorSidePanel } from './editor-side-panel';
import { SaveDialog } from './save-dialog';

interface PhotoEditorProps {
  readonly photoId: string;
  readonly galleryId?: string;
  readonly originalFilename?: string;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}

export function PhotoEditor({ photoId, galleryId, originalFilename, onClose, onSaved }: PhotoEditorProps) {
  const isMobile = useIsMobile();
  const {
    loadState,
    errorMessage,
    mode,
    setMode,
    settings,
    beforeAfter,
    setBeforeAfter,
    previewCanvasRef,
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
  const zoomEnabled = loadState === 'ready';
  const { viewportRef, contentRef } = useModalSlideZoom({
    photoId,
    shouldRender: loadState === 'ready',
    isActive: zoomEnabled,
    onZoomChange: () => undefined,
  });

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

  const sidePanel = (
    <EditorSidePanel
      mode={mode}
      setMode={setMode}
      settings={settings}
      setAdjustment={setAdjustment}
      setEffect={setEffect}
      setColorWheel={setColorWheel}
      setColorWheelLuminance={setColorWheelLuminance}
      setColorGradingGlobal={setColorGradingGlobal}
      setHsl={setHsl}
      setCurvePoints={setCurvePoints}
      builtInPresets={builtInPresets}
      customPresets={customPresets}
      applyBuiltInPreset={applyBuiltInPreset}
      applyCustomPreset={applyCustomPreset}
      saveCurrentAsPreset={saveCurrentAsPreset}
      renamePreset={renamePreset}
      overwritePreset={overwritePreset}
      deletePreset={deletePreset}
    />
  );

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

      <div className={cn('flex flex-1 overflow-hidden', isMobile && 'flex-col')}>
        <div
          ref={viewportRef}
          className={cn(
            'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black',
            zoomEnabled && 'touch-none'
          )}
        >
          {loadState === 'loading' && (
            <div className='absolute inset-0 z-10 flex items-center justify-center'>
              <Loader2 className='size-8 animate-spin text-white/70' />
            </div>
          )}

          {loadState === 'error' && (
            <div className='absolute inset-0 z-10 flex items-center justify-center'>
              <div className='max-w-sm text-center text-sm text-white/80'>{errorMessage}</div>
            </div>
          )}

          <div ref={contentRef} className='relative flex size-full items-center justify-center origin-center p-4 will-change-transform'>
            <canvas
              ref={previewCanvasRef}
              className={cn('max-h-full max-w-full', loadState !== 'ready' && 'hidden')}
            />
          </div>
        </div>

        {isMobile ? (
          <aside className='flex max-h-[42vh] shrink-0 flex-col border-t border-border bg-background'>
            <div className='overflow-y-auto p-4'>{sidePanel}</div>
          </aside>
        ) : (
          <aside className='w-80 shrink-0 overflow-y-auto border-l border-border bg-background p-4'>{sidePanel}</aside>
        )}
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
