'use client';

import { useEffect } from 'react';
import { usePhotoStore } from './store';
import { checkIsAdmin } from './admin-check';

export function AdminInitializer() {
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  useEffect(() => {
    async function init() {
      const isAdmin = await checkIsAdmin();
      setIsAdmin(isAdmin);
    }
    init();
  }, [setIsAdmin]);

  return null;
}
