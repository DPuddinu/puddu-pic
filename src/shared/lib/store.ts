import { create } from 'zustand';
import { ensureFingerprint } from '@/shared/lib/fingerprint';

interface Photo {
  id: string;
  imageUrl: string;
  avgRating: number;
  userRating: number;
  totalRatings: number;
  color?: string;
  caption?: string;
  filename?: string;
}

export type PendingGallery = {
  id: string;
  name: string;
  slug: string;
};

interface PhotoState {
  photos: Photo[];
  isLoading: boolean;
  fingerprint: string | null;
  isAdmin: boolean;
  pendingGallery: PendingGallery | null;
  setPhotos: (photos: Photo[]) => void;
  setLoading: (isLoading: boolean) => void;
  setFingerprint: (id: string) => void;
  setIsAdmin: (isAdmin: boolean) => void;
  setPendingGallery: (gallery: PendingGallery | null) => void;
}

export const usePhotoStore = create<PhotoState>((set) => ({
  photos: [],
  isLoading: true,
  fingerprint: null,
  isAdmin: false,
  pendingGallery: null,
  setPhotos: (photos) => set({ photos }),
  setLoading: (isLoading) => set({ isLoading }),
  setFingerprint: (id) => set({ fingerprint: id }),
  setIsAdmin: (isAdmin) => set({ isAdmin }),
  setPendingGallery: (pendingGallery) => set({ pendingGallery }),
}));

export function getOrCreateClientFingerprint(): string {
  const current = usePhotoStore.getState().fingerprint;
  if (current) return current;
  const next = ensureFingerprint();
  usePhotoStore.getState().setFingerprint(next);
  return next;
}
