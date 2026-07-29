'use client';

import { useEffect, useEffectEvent } from 'react';

interface UsePhotoEditorHotkeysOptions {
  readonly saveDialogOpen: boolean;
  readonly discardDialogOpen: boolean;
  readonly zoomEnabled: boolean;
  readonly touchLocked: boolean;
  readonly onEscape: () => void;
  readonly onResetZoom: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
}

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

export function usePhotoEditorHotkeys({
  saveDialogOpen,
  discardDialogOpen,
  zoomEnabled,
  touchLocked,
  onEscape,
  onResetZoom,
  onUndo,
  onRedo,
}: UsePhotoEditorHotkeysOptions) {
  const onEscapeClose = useEffectEvent(() => {
    onEscape();
  });

  const onResetZoomShortcut = useEffectEvent(() => {
    if (!zoomEnabled || !touchLocked) return;
    onResetZoom();
  });

  const onUndoShortcut = useEffectEvent(() => {
    onUndo();
  });

  const onRedoShortcut = useEffectEvent(() => {
    onRedo();
  });

  useEffect(() => {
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
}
