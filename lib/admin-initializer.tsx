'use client';

import { usePhotoStore } from './store';
import { ensureFingerprint } from './fingerprint';

export function AdminInitializer({ isAdmin }: { isAdmin: boolean }) {
  const storeIsAdmin = usePhotoStore((state) => state.isAdmin);
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  if (storeIsAdmin !== isAdmin) {
    setIsAdmin(isAdmin);
  }

  return null;
}

export function FingerprintInitializer() {
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const setFingerprint = usePhotoStore((state) => state.setFingerprint);

  if (fingerprint) return null;
  if (typeof window === 'undefined') return null;
  setFingerprint(ensureFingerprint());
  return null;
}
