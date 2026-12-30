'use client';

import { useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { toast } from 'sonner';
import { updateGalleryNameAction } from '@/features/admin/actions/galleries';
import { listFilteredPhotoFilenamesAction } from '@/features/admin/actions/photos';
import type { FilterState } from '@/features/gallery/components/filter-sheet';
import type { SortOrder } from '@/features/gallery/components/sort-popover';
import type { GallerySeed } from '@/features/gallery/hooks/gallery-view-helpers';
import { downloadGallery } from '@/features/gallery/lib/download';
import {
  galleryChrome,
  joinFilenamesCsv,
  type GalleryViewRole,
} from '@/features/gallery/lib/gallery-selection';
import { getErrorMessage, to } from '@/shared/lib/utils';

type UseGalleryActionsArgs = {
  gallery: GallerySeed;
  setGallery: React.Dispatch<React.SetStateAction<GallerySeed>>;
  galleryId: string | undefined;
  galleryNameInput: string;
  setGalleryNameInput: React.Dispatch<React.SetStateAction<string>>;
  pathname: string;
  searchParams: { toString(): string };
  role: GalleryViewRole;
  filters: FilterState;
  searchTerm: string;
  hasActiveFilter: boolean;
  filteredTotalCount: number;
};

export function useGalleryActions({
  gallery,
  setGallery,
  galleryId,
  galleryNameInput,
  setGalleryNameInput,
  pathname,
  searchParams,
  role,
  filters,
  searchTerm,
  hasActiveFilter,
  filteredTotalCount,
}: UseGalleryActionsArgs) {
  const transitionRouter = useTransitionRouter();
  const [isEditingGalleryName, setIsEditingGalleryName] = useState(false);
  const [isSavingGalleryName, setIsSavingGalleryName] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadProgressLabel, setDownloadProgressLabel] = useState<string | null>(null);

  async function handleSaveGalleryName() {
    const id = gallery?.id || gallery?._id;
    const nextName = galleryNameInput.trim();
    if (!id || !nextName) return;
    const previousName = gallery?.name;
    if (nextName === previousName) {
      setIsEditingGalleryName(false);
      return;
    }

    if (gallery) {
      setGallery({ ...gallery, name: nextName });
    }
    setIsEditingGalleryName(false);
    setIsSavingGalleryName(true);
    const outcome = await to(updateGalleryNameAction(id, nextName)).finally(() => {
      setIsSavingGalleryName(false);
    });

    if (outcome.error) {
      if (gallery) {
        setGallery({ ...gallery, name: previousName });
      }
      setGalleryNameInput(previousName ?? '');
      toast.error('Could not save gallery name');
      return;
    }

    toast.success('Gallery name updated');
  }

  function setSortOrder(newOrder: SortOrder) {
    const params = new URLSearchParams(searchParams.toString());
    if (newOrder === 'newest') {
      params.delete('sort');
    } else {
      params.set('sort', newOrder);
    }
    transitionRouter.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function setFilters(newFilters: FilterState) {
    const params = new URLSearchParams(searchParams.toString());
    if (newFilters.minRating) {
      params.set('rating', newFilters.minRating.toString());
    } else {
      params.delete('rating');
    }
    if (newFilters.color) {
      params.set('color', newFilters.color);
    } else {
      params.delete('color');
    }
    transitionRouter.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  async function handleCopySelectionString() {
    if (role !== 'photographer' || !galleryId || !hasActiveFilter) return;
    if (!navigator.clipboard) {
      toast.error('Clipboard is not available');
      return;
    }
    try {
      const filenames = await listFilteredPhotoFilenamesAction({
        galleryId,
        minRating: filters.minRating ?? undefined,
        color: filters.color ?? undefined,
        searchTerm: searchTerm || undefined,
      });
      const csv = joinFilenamesCsv(filenames);
      if (!csv) {
        toast.error('No filenames to copy');
        return;
      }
      await navigator.clipboard.writeText(csv);
      toast.success('Selection string copied');
    } catch {
      toast.error('Could not copy selection string');
    }
  }

  async function handleDownloadAll() {
    if (!galleryId || isDownloadingAll) return;
    if (
      !galleryChrome({
        role,
        mode: gallery?.mode,
        downloadsEnabled: gallery?.downloadsEnabled,
      }).canDownload
    ) {
      return;
    }

    if (filteredTotalCount === 0) {
      toast.error('No photos to download');
      return;
    }

    setIsDownloadingAll(true);
    setDownloadProgressLabel('Starting download…');
    await downloadGallery({
      galleryId,
      photoCount: filteredTotalCount,
      minRating: filters.minRating ?? undefined,
      color: filters.color ?? undefined,
      searchTerm: searchTerm || undefined,
      onProgress: (progress) => {
        setDownloadProgressLabel(progress.label);
      },
    })
      .then((result) => {
        if (result.mode === 'native') {
          toast.success(
            `Download started (${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'})`,
          );
        } else if (result.mode === 'client-zip') {
          toast.success(
            `Downloaded ${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'} as ZIP`,
          );
        } else {
          toast.success(
            `Download started (${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'})`,
          );
        }
      })
      .catch((error: unknown) => {
        toast.error(getErrorMessage(error, 'Download failed'));
      })
      .finally(() => {
        setIsDownloadingAll(false);
        setDownloadProgressLabel(null);
      });
  }

  return {
    isEditingGalleryName,
    setIsEditingGalleryName,
    isSavingGalleryName,
    isDownloadingAll,
    downloadProgressLabel,
    handleSaveGalleryName,
    setSortOrder,
    setFilters,
    handleCopySelectionString,
    handleDownloadAll,
  };
}
