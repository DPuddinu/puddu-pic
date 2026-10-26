'use client';

import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useSharedPhotoUpload } from '@/features/admin/components/photo-upload-provider';
import { isUploadableImage } from '@/features/admin/hooks/use-photo-upload';

function fileDrag(event: DragEvent<HTMLElement>) {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer || !Array.from(dataTransfer.types).includes('Files')) return null;
  return dataTransfer;
}

function staysInside(event: DragEvent<HTMLElement>) {
  const related = event.relatedTarget;
  return related instanceof Node && event.currentTarget.contains(related);
}

export function GalleryDropZone({ children }: Readonly<{ children: ReactNode }>) {
  const upload = useSharedPhotoUpload();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;
    const reset = () => setDragging(false);
    window.addEventListener('dragend', reset);
    return () => window.removeEventListener('dragend', reset);
  }, [dragging]);

  if (!upload) return children;

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!fileDrag(event) || staysInside(event)) return;
    event.preventDefault();
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!fileDrag(event) || staysInside(event)) return;
    event.preventDefault();
    setDragging(false);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    const dataTransfer = fileDrag(event);
    if (!dataTransfer) return;
    event.preventDefault();
    dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    const dataTransfer = fileDrag(event);
    if (!dataTransfer) return;
    event.preventDefault();
    setDragging(false);
    const images = Array.from(dataTransfer.files).filter(isUploadableImage);
    if (images.length === 0) {
      toast.error('Only image files can be uploaded');
      return;
    }
    if (upload.isUploading) {
      toast.error('Wait for the current upload to finish');
      return;
    }
    void upload.uploadFiles(images);
  };

  return (
    <div
      className="flex flex-1 flex-col"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {children}
      {dragging && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 top-16 z-40 p-3 sm:p-6">
          <div
            role="status"
            className="flex size-full items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/80 backdrop-blur-sm transition-opacity duration-200 ease-out-strong starting:opacity-0"
          >
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Upload className="size-7" />
              </div>
              <p className="text-lg font-medium tracking-tight">Drop images to upload</p>
              <p className="text-sm text-muted-foreground">They will be added to this gallery</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
