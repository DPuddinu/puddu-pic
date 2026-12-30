'use client';

import { AnimatePresence } from 'motion/react';
import {
  GallerySharePanel,
  type GallerySharePanelGallery,
} from '@/features/admin/components/gallery-share-panel';
import { GalleryPhotoGrid } from '@/features/gallery/components/gallery-photo-grid';
import { GalleryToolbar } from '@/features/gallery/components/gallery-toolbar';
import { PhotoModal } from '@/features/gallery/components/photo-modal';
import type { useGalleryView } from '@/features/gallery/hooks/use-gallery-view';
import type { GalleryViewRole } from '@/features/gallery/lib/gallery-selection';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { galleryDownloadLabel } from '@/shared/lib/utils';

export type GalleryViewState = ReturnType<typeof useGalleryView>;
export type LoadedGallery = NonNullable<GalleryViewState['gallery']>;

function photographerShareGallery(gallery: {
  id?: string;
  _id?: string;
  name?: string;
  slug?: string;
  mode?: string;
  status?: string;
  downloadsEnabled?: number;
  watermarkEnabled?: number;
  watermarkText?: string | null;
  pickLimit?: number | null;
  easyToken?: string | null;
  viewerToken?: string | null;
  reviewerToken?: string | null;
  deliveryToken?: string | null;
  hasReviewerPassword?: boolean;
}): GallerySharePanelGallery | null {
  const id = gallery.id || gallery._id;
  if (!id || !gallery.name || !gallery.slug) return null;
  if (gallery.mode !== 'easy' && gallery.mode !== 'pro') return null;
  if (gallery.status !== 'proof' && gallery.status !== 'delivery') return null;
  if (gallery.downloadsEnabled === undefined || gallery.watermarkEnabled === undefined) {
    return null;
  }
  if (gallery.pickLimit === undefined || gallery.hasReviewerPassword === undefined) {
    return null;
  }
  return {
    id,
    name: gallery.name,
    slug: gallery.slug,
    mode: gallery.mode,
    status: gallery.status,
    downloadsEnabled: gallery.downloadsEnabled,
    watermarkEnabled: gallery.watermarkEnabled,
    watermarkText: gallery.watermarkText ?? null,
    pickLimit: gallery.pickLimit,
    easyToken: gallery.easyToken ?? null,
    viewerToken: gallery.viewerToken ?? null,
    reviewerToken: gallery.reviewerToken ?? null,
    deliveryToken: gallery.deliveryToken ?? null,
    hasReviewerPassword: gallery.hasReviewerPassword,
  };
}

function visibleGalleryPhotos(g: GalleryViewState) {
  if (!g.chrome.hideMissingPreview) return g.filteredPhotos;
  return g.filteredPhotos.filter((photo) => photo.hasPreview !== false && Boolean(photo.imageUrl));
}

function selectedVisiblePhotoIndex(
  photoIdFromUrl: string | null,
  photos: ReturnType<typeof visibleGalleryPhotos>,
) {
  if (photoIdFromUrl === null) return -1;
  return photos.findIndex((photo) => photo.id === photoIdFromUrl);
}

function deleteSelectedDescription(count: number) {
  const noun = count === 1 ? 'photo' : 'photos';
  return `This will permanently delete ${count} selected ${noun}. This cannot be undone.`;
}

function GalleryLoadedToolbar({
  g,
  gallery,
  galleryId,
  role,
  photographer,
  onUploadComplete,
}: {
  readonly g: GalleryViewState;
  readonly gallery: LoadedGallery;
  readonly galleryId: string | undefined;
  readonly role: GalleryViewRole;
  readonly photographer: boolean;
  readonly onUploadComplete: () => void;
}) {
  const shareGallery = photographer ? photographerShareGallery(gallery) : null;
  return (
    <GalleryToolbar
      galleryName={gallery.name}
      galleryId={galleryId}
      galleryRole={role}
      mode={gallery.mode}
      downloadsEnabled={gallery.downloadsEnabled}
      editMode={g.isEditingGalleryName ? 'editing' : 'viewing'}
      galleryNameInput={g.galleryNameInput}
      saving={g.isSavingGalleryName}
      selectedCount={g.selectedPhotoIds.size}
      downloadDisabled={g.isDownloadingAll || g.isPhotosLoading || g.filteredTotalCount === 0}
      downloadLabel={galleryDownloadLabel(
        g.isDownloadingAll,
        g.isPhotosLoading,
        g.filteredTotalCount,
        g.downloadProgressLabel,
      )}
      filters={g.filters}
      sortOrder={g.sortOrder}
      hasActiveFilter={g.hasActiveFilter}
      selectionMode={g.selectionMode}
      shareControl={shareGallery ? <GallerySharePanel gallery={shareGallery} /> : undefined}
      onGalleryNameInputChange={g.setGalleryNameInput}
      onSaveGalleryName={g.handleSaveGalleryName}
      onCancelEditGalleryName={() => {
        g.setIsEditingGalleryName(false);
        g.setGalleryNameInput(gallery.name ?? '');
      }}
      onStartEditGalleryName={() => {
        g.setGalleryNameInput(gallery.name ?? '');
        g.setIsEditingGalleryName(true);
      }}
      onCopySelection={g.handleCopySelectionString}
      onDeleteSelected={g.handleDeleteSelected}
      onUploadComplete={onUploadComplete}
      onDownloadAll={g.handleDownloadAll}
      onToggleSelectionMode={g.handleToggleSelectionMode}
      onFiltersChange={g.setFilters}
      onSortChange={g.setSortOrder}
    />
  );
}

function GalleryLoadedGrid({
  g,
  gallery,
  role,
  photographer,
  photos,
}: {
  readonly g: GalleryViewState;
  readonly gallery: LoadedGallery;
  readonly role: GalleryViewRole;
  readonly photographer: boolean;
  readonly photos: ReturnType<typeof visibleGalleryPhotos>;
}) {
  return (
    <GalleryPhotoGrid
      photos={photos}
      selectedPhotoIds={g.selectedPhotoIds}
      selectionMode={g.selectionMode}
      status={g.status}
      isPhotosLoading={g.isPhotosLoading}
      searchTerm={g.searchTerm}
      emptyDetail={photographer ? 'Drop images here to upload.' : 'No photos in this gallery yet.'}
      galleryId={gallery.id}
      loadMoreRef={g.loadMoreRef}
      galleryRole={role}
      mode={gallery.mode}
      downloadsEnabled={gallery.downloadsEnabled}
      watermarkEnabled={gallery.watermarkEnabled}
      watermarkText={g.watermarkText}
      onImageClick={g.handlePhotoImageClick}
      onSelectClick={g.handlePhotoSelectClick}
      onRateOptimistic={g.handlePhotoRateOptimistic}
      onRateConfirmed={g.handlePhotoRateConfirmed}
      onColorOptimistic={g.handlePhotoColorOptimistic}
      onColorConfirmed={g.handlePhotoColorConfirmed}
      onDeleted={g.handlePhotoDeleted}
    />
  );
}

function GalleryLoadedModal({
  g,
  gallery,
  role,
  photos,
  selectedPhotoIndex,
}: {
  readonly g: GalleryViewState;
  readonly gallery: LoadedGallery;
  readonly role: GalleryViewRole;
  readonly photos: ReturnType<typeof visibleGalleryPhotos>;
  readonly selectedPhotoIndex: number;
}) {
  if (g.photoIdFromUrl === null || selectedPhotoIndex < 0) return null;
  return (
    <PhotoModal
      key="gallery-photo-modal"
      photos={photos}
      initialIndex={selectedPhotoIndex}
      lockScrollY={g.galleryScrollY}
      galleryRole={role}
      watermarkEnabled={gallery.watermarkEnabled}
      watermarkText={g.watermarkText}
      onClose={() => g.setPhotoInUrl(null)}
      onIndexChange={(index) => g.setPhotoInUrl(photos[index]?.id ?? null)}
      onNearEnd={g.loadMorePhotos}
      onPhotoRated={g.handlePhotoRateConfirmed}
      onPhotoColorChanged={(photoId, result) => {
        if (result) g.handlePhotoColorConfirmed(photoId, result);
      }}
    />
  );
}

export function GalleryLoadedPage({
  g,
  gallery,
  galleryId,
  role,
  photographer,
  onUploadComplete,
}: {
  readonly g: GalleryViewState;
  readonly gallery: LoadedGallery;
  readonly galleryId: string | undefined;
  readonly role: GalleryViewRole;
  readonly photographer: boolean;
  readonly onUploadComplete: () => void;
}) {
  const visiblePhotos = visibleGalleryPhotos(g);
  const selectedPhotoIndex = selectedVisiblePhotoIndex(g.photoIdFromUrl, visiblePhotos);

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <main className="container mx-auto py-8 px-4 transition-opacity duration-200 ease-out-strong starting:opacity-0">
        <div className="flex flex-col gap-8">
          <section className="space-y-4">
            <GalleryLoadedToolbar
              g={g}
              gallery={gallery}
              galleryId={galleryId}
              role={role}
              photographer={photographer}
              onUploadComplete={onUploadComplete}
            />
            <GalleryLoadedGrid
              g={g}
              gallery={gallery}
              role={role}
              photographer={photographer}
              photos={visiblePhotos}
            />
          </section>
        </div>
      </main>

      <AnimatePresence>
        <GalleryLoadedModal
          g={g}
          gallery={gallery}
          role={role}
          photos={visiblePhotos}
          selectedPhotoIndex={selectedPhotoIndex}
        />
      </AnimatePresence>

      <ConfirmDialog
        open={g.deleteSelectedOpen}
        onOpenChange={g.setDeleteSelectedOpen}
        title="Delete selected photos?"
        description={deleteSelectedDescription(g.selectedPhotoIds.size)}
        onConfirm={() => {
          void g.confirmDeleteSelected();
        }}
      />
    </div>
  );
}
