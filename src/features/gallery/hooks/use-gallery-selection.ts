'use client';

import { useEffect, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { deletePhotoAction } from '@/features/admin/actions/photos';
import type { GalleryPhoto } from '@/features/gallery/lib/gallery-photos';
import {
  gallerySelectionHotkey,
  type GalleryViewRole,
} from '@/features/gallery/lib/gallery-selection';
import { to } from '@/shared/lib/utils';

type UseGallerySelectionArgs = {
  galleryLoadKey: string | undefined;
  role: GalleryViewRole;
  filteredPhotosRef: RefObject<GalleryPhoto[]>;
  onRemovePhotos: (removedIds: ReadonlySet<string>) => void;
  onDecrementTotal: (count: number) => void;
  onBackfillAfterDelete: (deletedCount: number) => void;
  onReloadFirstPage: () => void;
};

export function useGallerySelection({
  galleryLoadKey,
  role,
  filteredPhotosRef,
  onRemovePhotos,
  onDecrementTotal,
  onBackfillAfterDelete,
  onReloadFirstPage,
}: UseGallerySelectionArgs) {
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [deleteSelectedOpen, setDeleteSelectedOpen] = useState(false);
  const [prevGalleryLoadKey, setPrevGalleryLoadKey] = useState(galleryLoadKey);

  if (prevGalleryLoadKey !== galleryLoadKey) {
    setPrevGalleryLoadKey(galleryLoadKey);
    setSelectedPhotoIds(new Set());
    setSelectionMode(false);
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (role !== 'photographer') return;
      const hotkey = gallerySelectionHotkey(event);
      if (!hotkey) return;

      event.preventDefault();
      if (hotkey === 'select-all') {
        setSelectionMode(true);
        setSelectedPhotoIds(new Set(filteredPhotosRef.current.map((photo) => photo.id)));
        return;
      }
      setSelectedPhotoIds(new Set());
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [filteredPhotosRef, role]);

  function togglePhotoSelected(photoId: string) {
    setSelectedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  }

  function deselectPhoto(photoId: string) {
    setSelectedPhotoIds((prev) => {
      if (!prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.delete(photoId);
      return next;
    });
  }

  function handlePhotoSelectClick(e: React.SyntheticEvent, photoId: string) {
    e.preventDefault();
    togglePhotoSelected(photoId);
  }

  function handleToggleSelectionMode() {
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      return;
    }
    setSelectionMode(true);
  }

  async function handleDeleteSelected() {
    if (selectedPhotoIds.size === 0) return;
    setDeleteSelectedOpen(true);
  }

  async function confirmDeleteSelected() {
    const ids = Array.from(selectedPhotoIds);
    const removedIds = new Set(selectedPhotoIds);
    setDeleteSelectedOpen(false);
    onRemovePhotos(removedIds);
    onDecrementTotal(ids.length);
    setSelectedPhotoIds(new Set());
    onBackfillAfterDelete(ids.length);
    const { error } = await to(Promise.all(ids.map((id) => deletePhotoAction(id))));
    if (error) {
      toast.error('Could not delete photos');
      onReloadFirstPage();
      return;
    }
    toast.success(`Deleted ${ids.length} photos`);
  }

  return {
    selectedPhotoIds,
    selectionMode,
    deleteSelectedOpen,
    setDeleteSelectedOpen,
    togglePhotoSelected,
    deselectPhoto,
    handlePhotoSelectClick,
    handleToggleSelectionMode,
    handleDeleteSelected,
    confirmDeleteSelected,
  };
}
