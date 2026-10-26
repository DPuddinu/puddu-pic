'use client';

import { createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ensureFingerprint } from '@/shared/lib/fingerprint';

export type PendingGallery = {
  id: string;
  name: string;
  slug: string;
};

type ClientSession = {
  isAdmin: boolean;
  fingerprint: string | null;
  pendingGallery: PendingGallery | null;
  setIsAdmin: (isAdmin: boolean) => void;
  setPendingGallery: (gallery: PendingGallery | null) => void;
};

const ClientSessionContext = createContext<ClientSession | null>(null);

function subscribeToFingerprint() {
  return () => {};
}

let browserFingerprint: string | undefined;

function readBrowserFingerprint() {
  browserFingerprint ??= ensureFingerprint();
  return browserFingerprint;
}

function useSessionFingerprint(initialFingerprint: string | null) {
  return useSyncExternalStore(
    subscribeToFingerprint,
    () => initialFingerprint ?? readBrowserFingerprint(),
    () => initialFingerprint,
  );
}

export function ClientSessionProvider({
  children,
  isAdmin: serverIsAdmin,
  fingerprint: initialFingerprint = null,
}: Readonly<{
  children: ReactNode;
  isAdmin: boolean;
  fingerprint?: string | null;
}>) {
  const [isAdmin, setIsAdmin] = useState(serverIsAdmin);
  const [trackedServerIsAdmin, setTrackedServerIsAdmin] = useState(serverIsAdmin);
  const fingerprint = useSessionFingerprint(initialFingerprint);
  const [pendingGallery, setPendingGallery] = useState<PendingGallery | null>(null);

  if (serverIsAdmin !== trackedServerIsAdmin) {
    setTrackedServerIsAdmin(serverIsAdmin);
    setIsAdmin(serverIsAdmin);
  }

  const session: ClientSession = {
    isAdmin,
    fingerprint,
    pendingGallery,
    setIsAdmin,
    setPendingGallery,
  };

  return <ClientSessionContext value={session}>{children}</ClientSessionContext>;
}

export function useClientSession(): ClientSession {
  const session = use(ClientSessionContext);
  if (!session) {
    throw new Error('useClientSession must be used within ClientSessionProvider');
  }
  return session;
}
