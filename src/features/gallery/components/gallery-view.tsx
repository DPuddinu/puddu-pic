'use client';

import { PhotoModal } from '@/features/gallery/components/photo-modal';
import { Link } from 'next-view-transitions';
import { AnimatePresence } from 'motion/react';
import { GalleryToolbar } from '@/features/gallery/components/gallery-toolbar';
import { GalleryPhotoGrid } from '@/features/gallery/components/gallery-photo-grid';
import { GalleryPageSkeleton } from '@/features/gallery/components/gallery-page-skeleton';
import { GalleryDropZone } from '@/features/gallery/components/gallery-drop-zone';
import { PhotoUploadProvider } from '@/features/admin/components/photo-upload-provider';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { useGalleryView } from '@/features/gallery/hooks/use-gallery-view';
import { galleryDownloadLabel } from '@/shared/lib/utils';

interface GalleryViewProps {
  readonly gallerySlug?: string;
  readonly initialGallery?: { id?: string; _id?: string; name?: string } | null;
}

export function GalleryView({ gallerySlug, initialGallery }: GalleryViewProps) {
  const g = useGalleryView(gallerySlug, initialGallery);

  if (!gallerySlug && !g.isGalleryLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-muted-foreground text-lg">Select a gallery to view photos.</p>
        <Link href="/galleries" className="mt-4 cursor-pointer text-primary hover:underline">
          View all galleries
        </Link>
      </div>
    );
  }

  if (g.hasFetchedGallery && g.gallery === null) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-muted-foreground text-lg">Gallery not found.</p>
        <Link href="/" className="mt-4 cursor-pointer text-primary hover:underline">
          Go back to galleries
        </Link>
      </div>
    );
  }

  if (g.isGalleryLoading || !g.gallery) {
    return <GalleryPageSkeleton galleryName={g.gallery?.name} />;
  }

  const galleryId = g.gallery.id || g.gallery._id;
  const refreshPhotos = () => g.loadPhotos(true, { merge: true });

  const galleryPage = (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <main className="container mx-auto py-8 px-4 transition-opacity duration-200 ease-out-strong starting:opacity-0">
        <div className="flex flex-col gap-8">
          <section className="space-y-4">
            <GalleryToolbar
              galleryName={g.gallery.name}
              galleryId={galleryId}
              role={g.isAdmin ? 'admin' : 'viewer'}
              editMode={g.isEditingGalleryName ? 'editing' : 'viewing'}
              galleryNameInput={g.galleryNameInput}
              saving={g.isSavingGalleryName}
              selectedCount={g.selectedPhotoIds.size}
              downloadDisabled={
                g.isDownloadingAll || g.isPhotosLoading || g.filteredTotalCount === 0
              }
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
              onGalleryNameInputChange={g.setGalleryNameInput}
              onSaveGalleryName={g.handleSaveGalleryName}
              onCancelEditGalleryName={() => {
                g.setIsEditingGalleryName(false);
                g.setGalleryNameInput(g.gallery?.name ?? '');
              }}
              onStartEditGalleryName={() => {
                g.setGalleryNameInput(g.gallery?.name ?? '');
                g.setIsEditingGalleryName(true);
              }}
              onCopySelection={g.handleCopySelectionString}
              onDeleteSelected={g.handleDeleteSelected}
              onUploadComplete={refreshPhotos}
              onDownloadAll={g.handleDownloadAll}
              onToggleSelectionMode={g.handleToggleSelectionMode}
              onFiltersChange={g.setFilters}
              onSortChange={g.setSortOrder}
            />

            <GalleryPhotoGrid
              photos={g.filteredPhotos}
              selectedPhotoIds={g.selectedPhotoIds}
              selectionMode={g.selectionMode}
              status={g.status}
              isPhotosLoading={g.isPhotosLoading}
              searchTerm={g.searchTerm}
              emptyDetail={g.isAdmin ? 'Drop images here to upload.' : undefined}
              galleryId={g.gallery.id}
              loadMoreRef={g.loadMoreRef}
              onImageClick={g.handlePhotoImageClick}
              onSelectClick={g.handlePhotoSelectClick}
              onRateOptimistic={g.handlePhotoRateOptimistic}
              onRateConfirmed={g.handlePhotoRateConfirmed}
              onColorOptimistic={g.handlePhotoColorOptimistic}
              onColorConfirmed={g.handlePhotoColorConfirmed}
              onDeleted={g.handlePhotoDeleted}
            />
          </section>
        </div>
      </main>

      <AnimatePresence>
        {g.photoIdFromUrl !== null && g.selectedPhotoIndex !== null && (
          <PhotoModal
            key="gallery-photo-modal"
            photos={g.filteredPhotos}
            initialIndex={g.selectedPhotoIndex}
            lockScrollY={g.galleryScrollY}
            onClose={() => g.setPhotoInUrl(null)}
            onIndexChange={(index) => g.setPhotoInUrl(g.filteredPhotos[index]?.id ?? null)}
            onNearEnd={g.loadMorePhotos}
            onPhotoRated={g.handlePhotoRateConfirmed}
            onPhotoColorChanged={(photoId, result) => {
              if (result) g.handlePhotoColorConfirmed(photoId, result);
            }}
          />
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={g.deleteSelectedOpen}
        onOpenChange={g.setDeleteSelectedOpen}
        title="Delete selected photos?"
        description={`This will permanently delete ${g.selectedPhotoIds.size} selected ${g.selectedPhotoIds.size === 1 ? 'photo' : 'photos'}. This cannot be undone.`}
        onConfirm={() => {
          void g.confirmDeleteSelected();
        }}
      />
    </div>
  );

  if (!g.isAdmin || !galleryId) return galleryPage;

  return (
    <PhotoUploadProvider galleryId={galleryId} onUploadComplete={refreshPhotos}>
      <GalleryDropZone>{galleryPage}</GalleryDropZone>
    </PhotoUploadProvider>
  );
}
