'use client';

import { useState, useRef } from 'react';
import { to } from '@/shared/lib/utils';
import { createPhotoPreviewAction, getR2UploadUrlAction } from '@/features/admin/actions/r2';
import { sendPhotoAction } from '@/features/admin/actions/photos';
import { createBlurDataUrl } from '@/shared/lib/blur-data-url';

const CONCURRENCY_LIMIT = 5;
const UPLOAD_COMPLETE_DEBOUNCE_MS = 500;
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.heic', '.heif'];

export const UPLOAD_ACCEPT = 'image/*,.png,.jpg,.jpeg,.webp,.avif,.gif,.heic,.heif';

export function isUploadableImage(file: File) {
  if (file.type.startsWith('image/')) return true;
  const name = file.name.toLowerCase();
  return IMAGE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

async function putUpload(
  uploadUrl: string,
  contentType: string,
  body: XMLHttpRequestBodyInit,
  filename: string,
  onProgress?: (loaded: number, total: number) => void,
) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<void>((resolve, reject) => {
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress?.(e.loaded, e.total);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Failed to upload "${filename}": status ${xhr.status}`));
      }
    });

    xhr.addEventListener('error', () => reject(new Error(`Network error uploading "${filename}"`)));
    xhr.addEventListener('abort', () => reject(new Error(`Upload of "${filename}" aborted`)));
  });

  xhr.open('PUT', uploadUrl);
  xhr.setRequestHeader('Content-Type', contentType);
  xhr.send(body);
  await promise;
}

export function usePhotoUpload(galleryId?: string, onUploadComplete?: () => void) {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadStats, setUploadStats] = useState({ completed: 0, total: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);

  const uploadFile = async (
    file: File,
    onProgress: (loaded: number, total: number) => void,
  ): Promise<void> => {
    if (!galleryId) throw new Error('No gallery selected');
    const requestedType = file.type || 'application/octet-stream';
    const blurDataUrlPromise = createBlurDataUrl(file);
    const { uploadUrl, key, contentType, bucketId } = await getR2UploadUrlAction(
      file.name,
      requestedType,
      file.size,
    );

    await putUpload(uploadUrl, contentType, file, file.name, onProgress);

    let previewR2Key: string | undefined;
    try {
      const previewKey = await createPhotoPreviewAction(key, bucketId);
      if (previewKey) {
        previewR2Key = previewKey;
      }
    } catch {
      previewR2Key = undefined;
    }

    const blurDataUrl = await blurDataUrlPromise;
    await sendPhotoAction({
      r2Key: key,
      bucketId,
      galleryId,
      filename: file.name,
      ...(blurDataUrl ? { blurDataUrl } : {}),
      ...(previewR2Key ? { previewR2Key } : {}),
    });
  };

  const uploadFiles = async (incoming: readonly File[]) => {
    if (uploadingRef.current) return;
    const files = incoming.filter(isUploadableImage);
    if (files.length === 0) return;

    uploadingRef.current = true;
    setIsUploading(true);
    setProgress(0);
    setUploadStats({ completed: 0, total: files.length });

    const fileProgresses = new Map<number, { loaded: number; total: number }>();
    files.forEach((file, index) => {
      fileProgresses.set(index, { loaded: 0, total: file.size });
    });

    const updateAggregateProgress = () => {
      let totalLoaded = 0;
      let totalSize = 0;

      fileProgresses.forEach((p) => {
        totalLoaded += p.loaded;
        totalSize += p.total;
      });

      if (totalSize > 0) {
        setProgress(Math.round((totalLoaded / totalSize) * 100));
      }
    };

    const queue = [...files.entries()];
    let completedCount = 0;
    let pendingUploadComplete = false;
    let uploadCompleteTimer: ReturnType<typeof setTimeout> | undefined;

    const flushUploadComplete = () => {
      if (!pendingUploadComplete) return;
      pendingUploadComplete = false;
      onUploadComplete?.();
    };

    const scheduleUploadComplete = () => {
      pendingUploadComplete = true;
      if (uploadCompleteTimer) clearTimeout(uploadCompleteTimer);
      uploadCompleteTimer = setTimeout(() => {
        uploadCompleteTimer = undefined;
        flushUploadComplete();
      }, UPLOAD_COMPLETE_DEBOUNCE_MS);
    };

    const worker = async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        const [index, file] = item;

        fileProgresses.set(index, { loaded: 0, total: file.size });

        const { error: fileError } = await to(
          uploadFile(file, (loaded, total) => {
            fileProgresses.set(index, { loaded, total });
            updateAggregateProgress();
          }),
          { duration: Infinity },
        );

        if (fileError) {
          console.error(`Failed to upload ${file.name}:`, fileError);
        } else {
          scheduleUploadComplete();
        }

        completedCount = completedCount + 1;
        setUploadStats((s) => ({ ...s, completed: completedCount }));
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY_LIMIT, files.length) }, worker);
    let workerError: unknown;
    try {
      await Promise.all(workers);
    } catch (error) {
      workerError = error;
    }
    if (uploadCompleteTimer) {
      clearTimeout(uploadCompleteTimer);
      uploadCompleteTimer = undefined;
    }
    flushUploadComplete();
    uploadingRef.current = false;
    setIsUploading(false);
    setProgress(0);
    setUploadStats({ completed: 0, total: 0 });
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (workerError !== undefined) {
      throw workerError;
    }
  };

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    void uploadFiles(files);
  };

  return {
    isUploading,
    progress,
    uploadStats,
    fileInputRef,
    folderInputRef,
    handleUpload,
    uploadFiles,
    startUpload: () => fileInputRef.current?.click(),
    startFolderUpload: () => folderInputRef.current?.click(),
  };
}
