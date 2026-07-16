'use client';

import { useEffect } from 'react';
import { usePhotoStore } from './store';

export function AdminInitializer({ isAdmin }: { isAdmin: boolean }) {
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  useEffect(() => {
    setIsAdmin(isAdmin);
  }, [isAdmin, setIsAdmin]);

  return null;
}
