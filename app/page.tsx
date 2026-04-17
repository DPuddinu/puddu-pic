"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PhotoCard, PhotoCardSkeleton } from "@/components/photo-card";
import { usePhotoStore } from "@/lib/store";
import { useMemo, useState } from "react";
import { PhotoModal } from "@/components/photo-modal";

export default function Home() {
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  
  const convexPhotos = useQuery(api.photos.list, fingerprint ? { clientFingerprint: fingerprint } : {});

  const photos = useMemo(() => {
    if (convexPhotos === undefined) return [];
    
    return convexPhotos.map((p) => ({
      id: p._id,
      imageUrl: p.url ?? "",
      avgRating: p.avgRating,
      userRating: p.userRating,
      totalRatings: p.totalRatings,
      color: p.color,
      caption: p.caption,
      filename: p.filename,
    }));
  }, [convexPhotos]);

  const isLoading = convexPhotos === undefined;

  if (isLoading) {
    return (
      <div className="flex-1 bg-zinc-50 dark:bg-black">
        <main className="container mx-auto py-8 px-4">
          <div className="flex flex-col gap-8">
            <section className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight">Recent Photos</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <PhotoCardSkeleton key={i} />
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-zinc-50 dark:bg-black">
      <main className="container mx-auto py-8 px-4">
        <div className="flex flex-col gap-8">
          <section className="space-y-4">
            <h2 className="text-2xl font-bold tracking-tight">Recent Photos</h2>
            {photos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <p className="text-muted-foreground">No photos yet. Be the first to share one!</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {photos.map((photo, index) => (
                  <PhotoCard
                    key={photo.id}
                    id={photo.id}
                    imageUrl={photo.imageUrl}
                    avgRating={photo.avgRating}
                    userRating={photo.userRating}
                    totalRatings={photo.totalRatings}
                    color={photo.color}
                    caption={photo.caption}
                    filename={photo.filename}
                    onClick={() => setSelectedPhotoIndex(index)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {selectedPhotoIndex !== null && (
        <PhotoModal
          photos={photos}
          initialIndex={selectedPhotoIndex}
          onClose={() => setSelectedPhotoIndex(null)}
        />
      )}
    </div>
  );
}
