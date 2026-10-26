'use client';

import { createContext, use, type ReactNode } from 'react';
import { usePhotoUpload } from '@/features/admin/hooks/use-photo-upload';

const PhotoUploadContext = createContext<ReturnType<typeof usePhotoUpload> | null>(null);

export function PhotoUploadProvider({
  galleryId,
  onUploadComplete,
  children,
}: Readonly<{
  galleryId: string;
  onUploadComplete?: () => void;
  children: ReactNode;
}>) {
  const upload = usePhotoUpload(galleryId, onUploadComplete);
  return <PhotoUploadContext value={upload}>{children}</PhotoUploadContext>;
}

export function useSharedPhotoUpload() {
  return use(PhotoUploadContext);
}
