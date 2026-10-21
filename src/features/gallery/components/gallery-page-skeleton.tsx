import { PhotoCardSkeleton } from '@/features/gallery/components/photo-card';

export function GalleryPageSkeleton({
  galleryName,
  count = 6,
}: {
  readonly galleryName?: string;
  readonly count?: number;
}) {
  return (
    <div className="flex-1 bg-zinc-50 dark:bg-black">
      <main className="container mx-auto py-8 px-4">
        <div className="flex flex-col gap-8">
          <section className="space-y-4">
            {galleryName ? (
              <h2 className="text-2xl font-bold tracking-tight">{galleryName}</h2>
            ) : (
              <div className="h-8 w-48 rounded skeleton" />
            )}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: count }).map((_, i) => (
                <PhotoCardSkeleton key={`skeleton-${i.toString()}`} />
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
