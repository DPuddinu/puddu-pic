'use client';

import { PhotoCardSkeleton } from '@/components/photo-card';
import { PhotoModal } from '@/components/photo-modal';
import { Link } from 'next-view-transitions';
import { GalleryToolbar } from '@/components/gallery-toolbar';
import { GalleryPhotoGrid } from '@/components/gallery-photo-grid';
import { useGalleryView } from '@/hooks/use-gallery-view';

interface GalleryViewProps {
  readonly gallerySlug?: string;
  readonly initialGallery?: { id?: string; _id?: string; name?: string } | null;
}

export function GalleryView({ gallerySlug, initialGallery }: GalleryViewProps) {
  const g = useGalleryView(gallerySlug, initialGallery);

  if (!gallerySlug && !g.isGalleryLoading) {
    return (
      <div className='flex flex-col items-center justify-center py-20 text-center'>
        <p className='text-muted-foreground text-lg'>Select a gallery to view photos.</p>
        <Link href='/galleries' className='mt-4 text-primary hover:underline'>
          View all galleries
        </Link>
      </div>
    );
  }

  if (g.hasFetchedGallery && g.gallery === null) {
    return (
      <div className='flex flex-col items-center justify-center py-20 text-center'>
        <p className='text-muted-foreground text-lg'>Gallery not found.</p>
        <Link href='/' className='mt-4 text-primary hover:underline'>
          Go back to galleries
        </Link>
      </div>
    );
  }

  if (g.isGalleryLoading) {
    return (
      <div className='flex-1 bg-zinc-50 dark:bg-black'>
        <main className='container mx-auto py-8 px-4'>
          <div className='flex flex-col gap-8'>
            <section className='space-y-4'>
              <div className='h-8 w-48 animate-pulse rounded bg-muted' />
              <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                {Array.from({ length: 6 }).map((_, i) => (
                  <PhotoCardSkeleton key={`skeleton-${gallerySlug}-${i}`} />
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className='flex-1 bg-zinc-50 dark:bg-black'>
      <main className='container mx-auto py-8 px-4'>
        <div className='flex flex-col gap-8'>
          <section className='space-y-4'>
            <GalleryToolbar
              galleryName={g.gallery?.name}
              galleryId={g.gallery?.id || g.gallery?._id}
              role={g.isAdmin ? 'admin' : 'viewer'}
              editMode={g.isEditingGalleryName ? 'editing' : 'viewing'}
              galleryNameInput={g.galleryNameInput}
              saving={g.isSavingGalleryName}
              selectedCount={g.selectedPhotoIds.size}
              selectedFilenamesCsv={g.selectedFilenamesCsv}
              downloadDisabled={g.isDownloadingAll || g.isPhotosLoading || g.filteredPhotos.length === 0}
              downloadLabel={g.isDownloadingAll ? 'Preparing…' : 'Download'}
              filters={g.filters}
              sortOrder={g.sortOrder}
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
              onCopySelection={g.handleCopySelectionForLightroom}
              onDeleteSelected={g.handleDeleteSelected}
              onUploadComplete={() => g.loadPhotos(true, { merge: true })}
              onDownloadAll={g.handleDownloadAll}
              onFiltersChange={g.setFilters}
              onSortChange={g.setSortOrder}
            />

            <GalleryPhotoGrid
              photos={g.filteredPhotos}
              selectedPhotoIds={g.selectedPhotoIds}
              status={g.status}
              isPhotosLoading={g.isPhotosLoading}
              searchTerm={g.searchTerm}
              galleryId={g.gallery?.id}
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

      {g.photoIdFromUrl !== null && g.selectedPhotoIndex !== null && (
        <PhotoModal
          key='gallery-photo-modal'
          photos={g.filteredPhotos}
          initialIndex={g.selectedPhotoIndex}
          isAdmin={g.isAdmin}
          galleryId={g.gallery?.id || g.gallery?._id}
          onClose={() => g.setPhotoInUrl(null)}
          onIndexChange={(index) => g.setPhotoInUrl(g.filteredPhotos[index]?.id ?? null)}
          onNearEnd={g.loadMorePhotos}
          onPhotoRated={g.handlePhotoRateConfirmed}
          onPhotoColorChanged={(photoId, result) => {
            if (result) g.handlePhotoColorConfirmed(photoId, result);
          }}
          onPhotoEdited={() => g.loadPhotos(true)}
        />
      )}
    </div>
  );
}
