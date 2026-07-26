'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePhotoEditor, type PhotoEditorSource } from '@/hooks/use-photo-editor';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModalSlideZoom } from '@/hooks/use-modal-slide-zoom';
import { usePhotoStore } from '@/lib/store';
import { EditorToolbar } from './editor-toolbar';
import { EditorSidePanel } from './editor-side-panel';
import { SaveDialog } from './save-dialog';
import { MaskPaintOverlay } from './mask-paint-overlay';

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
    activeMask,
    brush,
    setBrush,
    paintOriginUv,
    setPaintOriginUv,
    tipUv,
    setTipUv,
    addMask,
    deleteMask,
    renameMask,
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
    isLocal,
    defaultGalleryId,
    download,
    saveToGallery,
    saveFilename,
    setSaveFilename,
    editorSessionId,
  } = usePhotoEditor({ source, onSaved });
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const zoomEnabled = loadState === 'ready' && mode !== 'masks';
  const { viewportRef, contentRef } = useModalSlideZoom({
    photoId: editorSessionId,
    shouldRender: loadState === 'ready',
    isActive: zoomEnabled,
    onZoomChange: ignoreZoomChange,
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
      activeMaskSettings={activeMask?.settings ?? null}
      brush={brush}
      setActiveMaskId={setActiveMaskId}
      addMask={addMask}
      deleteMask={deleteMask}
      renameMask={renameMask}
      setMaskInvert={setMaskInvert}
      setMaskAmount={setMaskAmount}
      setBrush={setBrush}
      setMaskAdjustment={setMaskAdjustment}
      setMaskColorWheel={setMaskColorWheel}
      setMaskColorWheelLuminance={setMaskColorWheelLuminance}
      setMaskColorGradingGlobal={setMaskColorGradingGlobal}
      setMaskHsl={setMaskHsl}
      setMaskCurvePoints={setMaskCurvePoints}
      setMaskOrtonAmount={setMaskOrtonAmount}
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
        saveLabel={isLocal ? 'Download' : 'Save as new'}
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
          </div>
        </div>

        {isMobile ? (
          <aside
            className={cn(
              'flex shrink-0 flex-col border-t border-border bg-background',
              panelCollapsed ? 'max-h-none' : 'max-h-[42vh]'
            )}
          >
            <button
              type='button'
              className='flex w-full items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-muted-foreground'
              onClick={() => setPanelCollapsed((collapsed) => !collapsed)}
              aria-expanded={!panelCollapsed}
            >
              {/* <span className='h-1 w-8 rounded-full bg-border' /> */}
              {panelCollapsed ? <ChevronUp className='size-3.5' /> : <ChevronDown className='size-3.5' />}
            </button>
            {!panelCollapsed && <div className='min-h-0 flex-1 overflow-y-auto p-4 pt-0'>{sidePanel}</div>}
          </aside>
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
    </div>
  );
}
