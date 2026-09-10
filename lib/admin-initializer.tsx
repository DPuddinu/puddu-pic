'use client';

import { useEffect } from 'react';
import { usePhotoStore } from './store';
import { ensureFingerprint } from './fingerprint';

export function AdminInitializer({ isAdmin }: { isAdmin: boolean }) {
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  useEffect(() => {
    setIsAdmin(isAdmin);
  }, [isAdmin, setIsAdmin]);

  return null;
}

export function FingerprintInitializer() {
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const setFingerprint = usePhotoStore((state) => state.setFingerprint);

  useEffect(() => {
    if (fingerprint) return;
    setFingerprint(ensureFingerprint());
  }, [fingerprint, setFingerprint]);

  return null;
}
