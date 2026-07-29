'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { usePhotoEditor, type PhotoEditorSource } from '@/hooks/use-photo-editor';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModalSlideZoom } from '@/hooks/use-modal-slide-zoom';
import { usePhotoEditorHotkeys } from '@/hooks/use-photo-editor-hotkeys';
import { usePhotoStore } from '@/lib/store';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EditorToolbar } from './editor-toolbar';
import { EditorSidePanel } from './editor-side-panel';
import { SaveDialog } from './save-dialog';
import { CollapsibleEditorPanel } from './collapsible-editor-panel';
import { PhotoEditorCanvas } from './photo-editor-canvas';

interface PhotoEditorProps {
  readonly source: PhotoEditorSource;
  readonly onClose: () => void;
  readonly onSaved?: () => void;
}

function ignoreZoomChange(_zoomed: boolean): void {}

export function PhotoEditor({ source, onClose, onSaved }: PhotoEditorProps) {
  const isMobile = useIsMobile();
  const isAdmin = usePhotoStore((state) => state.isAdmin);
  const editor = usePhotoEditor({ source, onSaved });
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const zoomEnabled = editor.loadState === 'ready';
  const paintGestureActive =
    editor.mode === 'masks' ||
    (editor.mode === 'effects' && editor.retouchTool.workingWidth > 0);
  const { viewportRef, contentRef, touchLocked, resetZoom } = useModalSlideZoom({
    photoId: editor.editorSessionId,
    shouldRender: editor.loadState === 'ready',
    isActive: zoomEnabled,
    gesturePolicy: paintGestureActive ? 'pinchOnly' : 'default',
    onZoomChange: ignoreZoomChange,
  });

  function requestClose() {
    if (editor.isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    onClose();
  }

  usePhotoEditorHotkeys({
    saveDialogOpen,
    discardDialogOpen,
    zoomEnabled,
    touchLocked,
    onEscape: requestClose,
    onResetZoom: resetZoom,
    onUndo: editor.undo,
    onRedo: editor.redo,
  });

  async function handleDownload() {
    await editor.download(editor.saveFilename);
    setSaveDialogOpen(false);
  }

  async function handleSaveToGallery(galleryId: string) {
    await editor.saveToGallery(editor.saveFilename, galleryId);
    setSaveDialogOpen(false);
    onClose();
  }

  const sidePanel = (
    <EditorSidePanel
      mode={editor.mode}
      setMode={editor.setMode}
      settings={editor.settings}
      setAdjustment={editor.setAdjustment}
      setEffect={editor.setEffect}
      setColorWheel={editor.setColorWheel}
      setColorWheelLuminance={editor.setColorWheelLuminance}
      setColorGradingGlobal={editor.setColorGradingGlobal}
      setHsl={editor.setHsl}
      setCurvePoints={editor.setCurvePoints}
      masks={editor.settings.masks}
      activeMaskId={editor.activeMaskId}
      activeComponentId={editor.activeComponentId}
      activeMaskSettings={editor.activeMask?.settings ?? null}
      brush={editor.brush}
      setActiveMaskId={editor.setActiveMaskId}
      setActiveComponentId={editor.setActiveComponentId}
      addMask={editor.addMask}
      deleteMask={editor.deleteMask}
      renameMask={editor.renameMask}
      deleteMaskComponent={editor.deleteMaskComponent}
      renameMaskComponent={editor.renameMaskComponent}
      setMaskInvert={editor.setMaskInvert}
      setMaskAmount={editor.setMaskAmount}
      setBrush={editor.setBrush}
      setCombineMode={editor.setCombineMode}
      applyAiMask={editor.applyAiMask}
      setColorRangeParams={editor.setColorRangeParams}
      setLuminanceRangeParams={editor.setLuminanceRangeParams}
      aiMaskLoading={editor.aiMaskLoading}
      aiMaskError={editor.aiMaskError}
      setMaskAdjustment={editor.setMaskAdjustment}
      setMaskColorWheel={editor.setMaskColorWheel}
      setMaskColorWheelLuminance={editor.setMaskColorWheelLuminance}
      setMaskColorGradingGlobal={editor.setMaskColorGradingGlobal}
      setMaskHsl={editor.setMaskHsl}
      setMaskCurvePoints={editor.setMaskCurvePoints}
      setMaskOrtonAmount={editor.setMaskOrtonAmount}
      retouchTool={editor.retouchTool}
      setRetouchTool={editor.setRetouchTool}
      retouchPreparing={editor.retouchPreparing}
      prepareRetouch={editor.prepareRetouch}
      clearRetouch={editor.clearRetouch}
      builtInPresets={editor.builtInPresets}
      customPresets={editor.customPresets}
      favoritePresetIds={editor.favoritePresetIds}
      applyBuiltInPreset={editor.applyBuiltInPreset}
      applyCustomPreset={editor.applyCustomPreset}
      saveCurrentAsPreset={editor.saveCurrentAsPreset}
      renamePreset={editor.renamePreset}
      overwritePreset={editor.overwritePreset}
      toggleFavoritePreset={editor.toggleFavoritePreset}
      historyEntries={editor.historyEntries}
      activeHistoryIndex={editor.activeHistoryIndex}
      jumpToHistory={editor.jumpToHistory}
      snapshots={editor.snapshots}
      createSnapshot={editor.createSnapshot}
      renameSnapshot={editor.renameSnapshot}
      deleteSnapshot={editor.deleteSnapshot}
      restoreSnapshot={editor.restoreSnapshot}
    />
  );

  return (
    <div className='fixed inset-0 z-200 flex flex-col bg-background'>
      <EditorToolbar
        filename={editor.displayFilename}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        canResetZoom={zoomEnabled && touchLocked}
        beforeAfter={editor.beforeAfter}
        isSaving={editor.isSaving}
        saveLabel={editor.isLocal ? 'Download' : 'Save as new'}
        onUndo={editor.undo}
        onRedo={editor.redo}
        onReset={editor.resetAll}
        onResetZoom={resetZoom}
        onBeforeAfterChange={editor.setBeforeAfter}
        onDiscard={requestClose}
        onSaveClick={() => setSaveDialogOpen(true)}
      />

      <div className={cn('flex flex-1 overflow-hidden', isMobile && 'flex-col')}>
        <PhotoEditorCanvas
          loadState={editor.loadState}
          errorMessage={editor.errorMessage}
          mode={editor.mode}
          activeMaskId={editor.activeMaskId}
          maskOverlayVisible={editor.maskOverlayVisible}
          zoomEnabled={zoomEnabled}
          aiMaskLoading={editor.aiMaskLoading}
          brush={editor.brush}
          retouchTool={editor.retouchTool}
          paintOriginUv={editor.paintOriginUv}
          tipUv={editor.tipUv}
          viewportRef={viewportRef}
          contentRef={contentRef}
          previewCanvasRef={editor.previewCanvasRef}
          previewCanvas={previewCanvas}
          onPreviewCanvasChange={setPreviewCanvas}
          onPaintOriginChange={editor.setPaintOriginUv}
          onTipChange={editor.setTipUv}
          onBeginStroke={editor.beginMaskStroke}
          onStroke={editor.continueMaskStroke}
          onBeginShapeMove={editor.beginMaskShapeMove}
          onShapeMove={editor.continueMaskShapeMove}
          onBeginFeatherAdjust={editor.beginMaskFeatherAdjust}
          onFeatherChange={(feather) => editor.setBrush({ feather })}
          onEndStroke={editor.endMaskStroke}
          onCancelStroke={editor.cancelMaskStroke}
          onSetRetouchSource={editor.setRetouchSource}
          onBeginRetouchStroke={editor.beginRetouchStroke}
          onRetouchStroke={editor.continueRetouchStroke}
          onEndRetouchStroke={editor.endRetouchStroke}
          onCancelRetouchStroke={editor.cancelRetouchStroke}
        />

        {isMobile ? (
          <CollapsibleEditorPanel>{sidePanel}</CollapsibleEditorPanel>
        ) : (
          <aside className='w-80 shrink-0 overflow-y-auto border-l border-border bg-background p-4'>{sidePanel}</aside>
        )}
      </div>

      <SaveDialog
        open={saveDialogOpen}
        filename={editor.saveFilename}
        isSaving={editor.isSaving}
        isLocal={editor.isLocal}
        canSaveToGallery={isAdmin}
        defaultGalleryId={editor.defaultGalleryId}
        onFilenameChange={editor.setSaveFilename}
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
          editor.resetAll();
          onClose();
        }}
      />
    </div>
  );
}
