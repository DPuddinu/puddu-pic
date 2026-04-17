"use client";

import { usePaginatedQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PhotoCard, PhotoCardSkeleton } from "@/components/photo-card";
import { usePhotoStore } from "@/lib/store";
import { useEffect, useMemo, useState, useRef, Suspense } from "react";
import { PhotoModal } from "@/components/photo-modal";
import { SortPopover, type SortOrder } from "@/components/sort-popover";
import { FilterSheet, type FilterState } from "@/components/filter-sheet";
import { useSearchParams, useRouter, usePathname } from "next/navigation";

const ITEMS_PER_PAGE = 9;

function HomeContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  
  // Sync state with URL
  const sortOrder = (searchParams.get("sort") as SortOrder) || "newest";
  const filters: FilterState = useMemo(() => ({
    minRating: searchParams.get("rating") ? parseInt(searchParams.get("rating")!) : null,
    color: searchParams.get("color") || null,
  }), [searchParams]);

  const setSortOrder = (newOrder: SortOrder) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newOrder === "newest") {
      params.delete("sort");
    } else {
      params.set("sort", newOrder);
    }
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const setFilters = (newFilters: FilterState) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newFilters.minRating) {
      params.set("rating", newFilters.minRating.toString());
    } else {
      params.delete("rating");
    }
    if (newFilters.color) {
      params.set("color", newFilters.color);
    } else {
      params.delete("color");
    }
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  
  const { results: convexPhotos, status, loadMore } = usePaginatedQuery(
    api.photos.listPaginated, 
    { 
      clientFingerprint: fingerprint ?? undefined,
      sortOrder,
      minRating: filters.minRating ?? undefined,
      color: filters.color ?? undefined,
    },
    { initialNumItems: ITEMS_PER_PAGE }
  );

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && status === "CanLoadMore") {
          loadMore(ITEMS_PER_PAGE);
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => observer.disconnect();
  }, [status, loadMore]);

  const photos = useMemo(() => {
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

  const isLoading = status === "LoadingFirstPage";

  if (isLoading) {
    return (
      <div className="flex-1 bg-zinc-50 dark:bg-black">
        <main className="container mx-auto py-8 px-4">
          <div className="flex flex-col gap-8">
            <section className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight">Recent Photos</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <PhotoCardSkeleton key={`skeleton-${i}`} />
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
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-2xl font-bold tracking-tight">Recent Photos</h2>
              <div className="flex items-center gap-2">
                <FilterSheet filters={filters} onFiltersChange={setFilters} />
                <SortPopover value={sortOrder} onChange={setSortOrder} />
              </div>
            </div>
            
            {photos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <p className="text-muted-foreground">No photos yet. Be the first to share one!</p>
              </div>
            ) : (
              <>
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
                
                <div 
                  ref={loadMoreRef} 
                  className="mt-8 flex justify-center py-4"
                >
                  {status === "LoadingMore" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <PhotoCardSkeleton key={`loading-skeleton-${i}`} />
                  ))}
                </div>
                  )}
                </div>
              </>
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

export default function Home() {
  return (
    <Suspense>
      <HomeContent />
    </Suspense>
  );
}
