'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePhotoEditor, type PhotoEditorSource } from '@/hooks/use-photo-editor';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModalSlideZoom } from '@/hooks/use-modal-slide-zoom';
import { usePhotoStore } from '@/lib/store';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EditorToolbar } from './editor-toolbar';
import { EditorSidePanel } from './editor-side-panel';
import { SaveDialog } from './save-dialog';
import { MaskPaintOverlay } from './mask-paint-overlay';
import { CollapsibleEditorPanel } from './collapsible-editor-panel';

interface PhotoEditorProps {
  readonly source: PhotoEditorSource;
  readonly onClose: () => void;
  readonly onSaved?: () => void;
}

function ignoreZoomChange(_zoomed: boolean): void {}

export function PhotoEditor({ source, onClose, onSaved }: PhotoEditorProps) {
  const isMobile = useIsMobile();
  const isAdmin = usePhotoStore((state) => state.isAdmin);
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
    activeMaskId,
    setActiveMaskId,
    activeComponentId,
    setActiveComponentId,
    activeMask,
    brush,
    setBrush,
    setCombineMode,
    applyAiMask,
    setColorRangeParams,
    setLuminanceRangeParams,
    aiMaskLoading,
    aiMaskError,
    paintOriginUv,
    setPaintOriginUv,
    tipUv,
    setTipUv,
    maskOverlayVisible,
    addMask,
    deleteMask,
    renameMask,
    deleteMaskComponent,
    renameMaskComponent,
    setMaskInvert,
    setMaskAmount,
    setMaskAdjustment,
    setMaskColorWheel,
    setMaskColorWheelLuminance,
    setMaskColorGradingGlobal,
    setMaskHsl,
    setMaskCurvePoints,
    setMaskOrtonAmount,
    beginMaskStroke,
    beginMaskShapeMove,
    beginMaskFeatherAdjust,
    continueMaskStroke,
    continueMaskShapeMove,
    endMaskStroke,
    builtInPresets,
    customPresets,
    favoritePresetIds,
    applyBuiltInPreset,
    applyCustomPreset,
    saveCurrentAsPreset,
    renamePreset,
    overwritePreset,
    toggleFavoritePreset,
    undo,
    redo,
    jumpToHistory,
    historyEntries,
    activeHistoryIndex,
    snapshots,
    createSnapshot,
    renameSnapshot,
    deleteSnapshot,
    restoreSnapshot,
    canUndo,
    canRedo,
    resetAll,
    isDirty,
    isSaving,
    isLocal,
    defaultGalleryId,
    download,
    saveToGallery,
    saveFilename,
    setSaveFilename,
    displayFilename,
    editorSessionId,
  } = usePhotoEditor({ source, onSaved });
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const zoomEnabled = loadState === 'ready' && mode !== 'masks';
  const { viewportRef, contentRef, touchLocked, resetZoom } = useModalSlideZoom({
    photoId: editorSessionId,
    shouldRender: loadState === 'ready',
    isActive: zoomEnabled,
    onZoomChange: ignoreZoomChange,
  });

  function requestClose() {
    if (isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    onClose();
  }

  const onEscapeClose = useEffectEvent(() => {
    requestClose();
  });

  const onResetZoomShortcut = useEffectEvent(() => {
    if (!zoomEnabled || !touchLocked) return;
    resetZoom();
  });

  const onUndoShortcut = useEffectEvent(() => {
    undo();
  });

  const onRedoShortcut = useEffectEvent(() => {
    redo();
  });

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      if (target instanceof HTMLTextAreaElement) return true;
      if (target instanceof HTMLInputElement) {
        return !['button', 'checkbox', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(
          target.type
        );
      }
      return false;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (saveDialogOpen || discardDialogOpen) return;
        event.preventDefault();
        onEscapeClose();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && (event.key === '0' || event.code === 'Digit0')) {
        if (saveDialogOpen || discardDialogOpen) return;
        event.preventDefault();
        onResetZoomShortcut();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const isZ = event.code === 'KeyZ' || event.key.toLowerCase() === 'z';
      const isY = event.code === 'KeyY' || event.key.toLowerCase() === 'y';
      if (isZ && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        onUndoShortcut();
        return;
      }
      if ((isZ && event.shiftKey) || (isY && !event.shiftKey)) {
        event.preventDefault();
        event.stopPropagation();
        onRedoShortcut();
      }
    }
    globalThis.addEventListener('keydown', onKeyDown, true);
    return () => globalThis.removeEventListener('keydown', onKeyDown, true);
  }, [saveDialogOpen, discardDialogOpen]);

  async function handleDownload() {
    await download(saveFilename);
    setSaveDialogOpen(false);
  }

  async function handleSaveToGallery(galleryId: string) {
    await saveToGallery(saveFilename, galleryId);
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
      masks={settings.masks}
      activeMaskId={activeMaskId}
      activeComponentId={activeComponentId}
      activeMaskSettings={activeMask?.settings ?? null}
      brush={brush}
      setActiveMaskId={setActiveMaskId}
      setActiveComponentId={setActiveComponentId}
      addMask={addMask}
      deleteMask={deleteMask}
      renameMask={renameMask}
      deleteMaskComponent={deleteMaskComponent}
      renameMaskComponent={renameMaskComponent}
      setMaskInvert={setMaskInvert}
      setMaskAmount={setMaskAmount}
      setBrush={setBrush}
      setCombineMode={setCombineMode}
      applyAiMask={applyAiMask}
      setColorRangeParams={setColorRangeParams}
      setLuminanceRangeParams={setLuminanceRangeParams}
      aiMaskLoading={aiMaskLoading}
      aiMaskError={aiMaskError}
      setMaskAdjustment={setMaskAdjustment}
      setMaskColorWheel={setMaskColorWheel}
      setMaskColorWheelLuminance={setMaskColorWheelLuminance}
      setMaskColorGradingGlobal={setMaskColorGradingGlobal}
      setMaskHsl={setMaskHsl}
      setMaskCurvePoints={setMaskCurvePoints}
      setMaskOrtonAmount={setMaskOrtonAmount}
      builtInPresets={builtInPresets}
      customPresets={customPresets}
      favoritePresetIds={favoritePresetIds}
      applyBuiltInPreset={applyBuiltInPreset}
      applyCustomPreset={applyCustomPreset}
      saveCurrentAsPreset={saveCurrentAsPreset}
      renamePreset={renamePreset}
      overwritePreset={overwritePreset}
      toggleFavoritePreset={toggleFavoritePreset}
      historyEntries={historyEntries}
      activeHistoryIndex={activeHistoryIndex}
      jumpToHistory={jumpToHistory}
      snapshots={snapshots}
      createSnapshot={createSnapshot}
      renameSnapshot={renameSnapshot}
      deleteSnapshot={deleteSnapshot}
      restoreSnapshot={restoreSnapshot}
    />
  );

  return (
    <div className='fixed inset-0 z-200 flex flex-col bg-background'>
      <EditorToolbar
        filename={displayFilename}
        canUndo={canUndo}
        canRedo={canRedo}
        canResetZoom={zoomEnabled && touchLocked}
        beforeAfter={beforeAfter}
        isSaving={isSaving}
        saveLabel={isLocal ? 'Download' : 'Save as new'}
        onUndo={undo}
        onRedo={redo}
        onReset={resetAll}
        onResetZoom={resetZoom}
        onBeforeAfterChange={setBeforeAfter}
        onDiscard={requestClose}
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
            <div className='absolute inset-0 z-10 flex items-center justify-center p-4'>
              <div className='aspect-4/5 size-full max-h-full max-w-full rounded-lg skeleton' />
            </div>
          )}

          {loadState === 'error' && (
            <div className='absolute inset-0 z-10 flex items-center justify-center'>
              <div className='max-w-sm text-center text-sm text-white/80'>{errorMessage}</div>
            </div>
          )}

          <div ref={contentRef} className={cn('relative flex size-full items-center justify-center origin-center p-4', zoomEnabled && 'will-change-transform')}>
            <canvas
              ref={(node) => {
                previewCanvasRef.current = node;
                setPreviewCanvas(node);
              }}
              className={cn('max-h-full max-w-full', loadState !== 'ready' && 'hidden')}
            />
            <MaskPaintOverlay
              enabled={loadState === 'ready' && mode === 'masks' && activeMaskId !== null}
              showGuides={maskOverlayVisible}
              canvas={previewCanvas}
              brush={brush}
              paintOriginUv={paintOriginUv}
              tipUv={tipUv}
              onPaintOriginChange={setPaintOriginUv}
              onTipChange={setTipUv}
              onBeginStroke={beginMaskStroke}
              onStroke={continueMaskStroke}
              onBeginShapeMove={beginMaskShapeMove}
              onShapeMove={continueMaskShapeMove}
              onBeginFeatherAdjust={beginMaskFeatherAdjust}
              onFeatherChange={(feather) => setBrush({ feather })}
              onEndStroke={endMaskStroke}
            />
            {aiMaskLoading && loadState === 'ready' && (
              <div className='pointer-events-none absolute inset-0 z-30 flex items-center justify-center'>
                <Loader2 className='size-10 animate-spin text-white drop-shadow-md' aria-label='Running AI mask' />
              </div>
            )}
          </div>
        </div>

        {isMobile ? (
          <CollapsibleEditorPanel>{sidePanel}</CollapsibleEditorPanel>
        ) : (
          <aside className='w-80 shrink-0 overflow-y-auto border-l border-border bg-background p-4'>{sidePanel}</aside>
        )}
      </div>

      <SaveDialog
        open={saveDialogOpen}
        filename={saveFilename}
        isSaving={isSaving}
        isLocal={isLocal}
        canSaveToGallery={isAdmin}
        defaultGalleryId={defaultGalleryId}
        onFilenameChange={setSaveFilename}
        onOpenChange={setSaveDialogOpen}
        onDownload={handleDownload}
        onSaveToGallery={handleSaveToGallery}
      />

      <ConfirmDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        title='Discard changes?'
        description='Your edits to this photo will be lost. This cannot be undone.'
        confirmLabel='Discard'
        onConfirm={() => {
          setDiscardDialogOpen(false);
          resetAll();
          onClose();
        }}
      />
    </div>
  );
}
