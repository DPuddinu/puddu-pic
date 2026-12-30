import {
  CLIENT_ZIP_MAX_PHOTOS,
  NATIVE_STREAM_MAX_PHOTOS,
} from '@/features/gallery/lib/download-constants';
import { clientZipDownload } from '@/features/gallery/lib/download-client-zip';
import {
  nativeStreamDownload,
  type DownloadProgress,
} from '@/features/gallery/lib/download-helpers';
import { backgroundJobDownload } from '@/features/gallery/lib/download-job';

export { triggerDownload, type DownloadProgress } from '@/features/gallery/lib/download-helpers';

export async function downloadGallery(args: {
  galleryId: string;
  photoCount: number;
  minRating?: number;
  color?: string;
  searchTerm?: string;
  onProgress?: (progress: DownloadProgress) => void;
}) {
  args.onProgress?.({
    phase: 'starting',
    completed: 0,
    total: args.photoCount,
    label: 'Starting download…',
  });

  if (args.photoCount <= NATIVE_STREAM_MAX_PHOTOS) {
    nativeStreamDownload(args);
    args.onProgress?.({
      phase: 'done',
      completed: args.photoCount,
      total: args.photoCount,
      label: 'Download started',
    });
    return { mode: 'native' as const };
  }

  if (args.photoCount <= CLIENT_ZIP_MAX_PHOTOS) {
    await clientZipDownload(args, args.onProgress);
    args.onProgress?.({
      phase: 'done',
      completed: args.photoCount,
      total: args.photoCount,
      label: 'Download complete',
    });
    return { mode: 'client-zip' as const };
  }

  await backgroundJobDownload(args, args.onProgress);
  args.onProgress?.({
    phase: 'done',
    completed: args.photoCount,
    total: args.photoCount,
    label: 'Download started',
  });
  return { mode: 'job' as const };
}

/** @deprecated Use downloadGallery */
export async function downloadGalleryZip(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
  photoCount?: number;
}) {
  await downloadGallery({
    ...args,
    photoCount: args.photoCount ?? CLIENT_ZIP_MAX_PHOTOS,
  });
}
