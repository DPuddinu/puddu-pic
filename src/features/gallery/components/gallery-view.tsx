'use client';

import { Link } from 'next-view-transitions';
import { usePathname } from 'next/navigation';
import { PhotoUploadProvider } from '@/features/admin/components/photo-upload-provider';
import { GalleryDropZone } from '@/features/gallery/components/gallery-drop-zone';
import {
  GalleryLoadedPage,
  type GalleryViewState,
} from '@/features/gallery/components/gallery-loaded-page';
import { GalleryPageSkeleton } from '@/features/gallery/components/gallery-page-skeleton';
import { useGalleryView } from '@/features/gallery/hooks/use-gallery-view';
import {
  parseShareGalleryPath,
  type GalleryViewRole,
} from '@/features/gallery/lib/gallery-selection';

interface GalleryViewProps {
  readonly gallerySlug?: string;
  readonly initialGallery?: { id?: string; _id?: string; name?: string } | null;
  readonly role?: GalleryViewRole;
}

function GalleryViewMessage({
  message,
  href,
  linkLabel,
}: {
  readonly message: string;
  readonly href: string;
  readonly linkLabel: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <p className="text-muted-foreground text-lg">{message}</p>
      <Link href={href} className="mt-4 cursor-pointer text-primary hover:underline">
        {linkLabel}
      </Link>
    </div>
  );
}

function GalleryLoadedView({
  g,
  role,
}: {
  readonly g: GalleryViewState;
  readonly role: GalleryViewRole;
}) {
  const gallery = g.gallery;
  if (!gallery) {
    return <GalleryPageSkeleton galleryName={undefined} />;
  }

  const galleryId = gallery.id || gallery._id;
  const refreshPhotos = () => g.loadPhotos(true, { merge: true });
  const photographer = role === 'photographer';
  const galleryPage = (
    <GalleryLoadedPage
      g={g}
      gallery={gallery}
      galleryId={galleryId}
      role={role}
      photographer={photographer}
      onUploadComplete={refreshPhotos}
    />
  );

  if (!photographer || !galleryId) return galleryPage;

  return (
    <PhotoUploadProvider galleryId={galleryId} onUploadComplete={refreshPhotos}>
      <GalleryDropZone>{galleryPage}</GalleryDropZone>
    </PhotoUploadProvider>
  );
}

export function GalleryView({ gallerySlug, initialGallery, role: roleProp }: GalleryViewProps) {
  const pathname = usePathname();
  const shareRoute = parseShareGalleryPath(pathname);
  const g = useGalleryView(gallerySlug, initialGallery);
  const role = roleProp ?? g.role;

  if (!gallerySlug && !shareRoute && !g.isGalleryLoading) {
    return (
      <GalleryViewMessage
        message="Select a gallery to view photos."
        href="/galleries"
        linkLabel="View all galleries"
      />
    );
  }

  if (g.hasFetchedGallery && g.gallery === null) {
    return (
      <GalleryViewMessage message="Gallery not found." href="/" linkLabel="Go back to galleries" />
    );
  }

  if (g.isGalleryLoading || !g.gallery) {
    return <GalleryPageSkeleton galleryName={g.gallery?.name} />;
  }

  return <GalleryLoadedView g={g} role={role} />;
}
