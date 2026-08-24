'use client';

import { useEffect } from 'react';

function isEditScope(scope: string) {
  try {
    return new URL(scope).pathname.startsWith('/edit');
  } catch {
    return false;
  }
}

export function SwScopeGuard() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/edit')) return;
    if (!('serviceWorker' in navigator)) return;

    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      void Promise.all(
        registrations.filter((registration) => !isEditScope(registration.scope)).map((registration) => registration.unregister())
      );
    });
  }, []);

  return null;
}
