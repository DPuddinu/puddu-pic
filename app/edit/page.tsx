'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { LocalEditPicker } from '@/components/photo-editor/local-edit-picker';
import {
  subscribePendingLocalEditFile,
  takePendingLocalEditFile,
} from '@/lib/photo-editor/local-edit-handoff';

const PhotoEditor = dynamic(() => import('@/components/photo-editor/photo-editor').then((mod) => mod.PhotoEditor), {
  ssr: false,
});

export default function EditPage() {
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    const pending = takePendingLocalEditFile();
    if (pending) setFile(pending);
    return subscribePendingLocalEditFile(setFile);
  }, []);

  if (file) {
    return (
      <PhotoEditor
        source={{ kind: 'local', file }}
        onClose={() => setFile(null)}
      />
    );
  }

  return <LocalEditPicker onFile={setFile} />;
}
