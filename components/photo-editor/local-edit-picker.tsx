'use client';

import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UPLOAD_ACCEPT } from '@/lib/photo-editor/raw-formats';
import { cn } from '@/lib/utils';

interface LocalEditPickerProps {
  readonly onFile: (file: File) => void;
}

export function LocalEditPicker({ onFile }: LocalEditPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function takeFirstFile(files: FileList | null) {
    const file = files?.[0];
    if (file) onFile(file);
  }

  return (
    <div className='flex min-h-[calc(100vh-4rem)] items-center justify-center px-4'>
      <div
        className={cn(
          'flex w-full max-w-lg flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-muted/30 px-8 py-16 text-center transition-colors',
          isDragging && 'border-primary bg-primary/5'
        )}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          takeFirstFile(event.dataTransfer.files);
        }}
      >
        <ImagePlus className='size-10 text-muted-foreground' />
        <div className='space-y-1'>
          <h1 className='text-lg font-semibold tracking-tight'>Edit a photo locally</h1>
          <p className='text-sm text-muted-foreground'>Drop an image or RAW file here</p>
        </div>
        <input
          ref={inputRef}
          type='file'
          accept={UPLOAD_ACCEPT}
          className='hidden'
          onChange={(event) => {
            takeFirstFile(event.target.files);
            event.target.value = '';
          }}
        />
        <Button onClick={() => inputRef.current?.click()}>Choose file</Button>
      </div>
    </div>
  );
}
