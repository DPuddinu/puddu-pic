'use client';

import { usePhotoStore } from './store';

export function AdminInitializer({ isAdmin }: { isAdmin: boolean }) {
  const storeIsAdmin = usePhotoStore((state) => state.isAdmin);
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  if (storeIsAdmin !== isAdmin) {
    setIsAdmin(isAdmin);
  }

  return null;
}
