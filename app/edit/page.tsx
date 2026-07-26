'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { LocalEditPicker } from '@/components/photo-editor/local-edit-picker';
import {
  subscribePendingLocalEditFile,
  takePendingLocalEditFile,
} from '@/lib/photo-editor/local-edit-handoff';
import {
  clearLocalEditSession,
  loadLocalEditSession,
  saveLocalEditSession,
} from '@/lib/photo-editor/local-edit-session';

const PhotoEditor = dynamic(() => import('@/components/photo-editor/photo-editor').then((mod) => mod.PhotoEditor), {
  ssr: false,
});

export default function EditPage() {
  const [file, setFile] = useState<File | null>(() => takePendingLocalEditFile());
  const [ready, setReady] = useState(() => file !== null);

  useEffect(() => {
    return subscribePendingLocalEditFile((next) => {
      setFile(next);
      void saveLocalEditSession(next);
    });
  }, []);

  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    void (async () => {
      const restored = await loadLocalEditSession();
      if (cancelled) return;
      if (restored) setFile(restored);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (file) void saveLocalEditSession(file);
  }, [file]);

  function handleFile(next: File) {
    setFile(next);
    void saveLocalEditSession(next);
  }

  async function handleClose() {
    await clearLocalEditSession();
    setFile(null);
  }

  if (!ready) return null;

  if (file) {
    return (
      <PhotoEditor
        source={{ kind: 'local', file }}
        onClose={handleClose}
      />
    );
  }

  return <LocalEditPicker onFile={handleFile} />;
}
