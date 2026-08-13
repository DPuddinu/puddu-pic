"use client";

import { useState, useRef } from "react";
import { to } from "@/lib/utils";
import { getR2UploadUrlAction } from "@/actions/r2";
import { sendPhotoAction } from "@/actions/photos";
import { isRawFilename, mimeTypeForUpload, UPLOAD_ACCEPT } from "@/lib/photo-editor/raw-formats";
import { decodeRasterBlobToFloat } from "@/lib/photo-editor/float-image";
import { srgbFloatToDisplayBytes } from "@/lib/photo-editor/tonemap";

const CONCURRENCY_LIMIT = 5;
const UPLOAD_COMPLETE_DEBOUNCE_MS = 500;

export { UPLOAD_ACCEPT };

const PREVIEW_MAX_LONG_EDGE = 2560;
const PREVIEW_JPEG_QUALITY = 0.9;

async function encodeSrgbFloatToJpegBlob(image: {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create preview canvas");
  const imageData = ctx.createImageData(image.width, image.height);
  for (let i = 0, p = 0; i < image.width * image.height; i++, p += 4) {
    const [r, g, b] = srgbFloatToDisplayBytes(image.data[p] ?? 0, image.data[p + 1] ?? 0, image.data[p + 2] ?? 0);
    imageData.data[p] = r;
    imageData.data[p + 1] = g;
    imageData.data[p + 2] = b;
    imageData.data[p + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Failed to encode preview JPEG"));
        else resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}

async function makeRasterPreviewBlob(file: File): Promise<Blob | null> {
  if (isRawFilename(file.name)) return null;
  try {
    const floatImage = await decodeRasterBlobToFloat(file);
    const longEdge = Math.max(floatImage.width, floatImage.height, 1);
    if (longEdge <= PREVIEW_MAX_LONG_EDGE) {
      return await encodeSrgbFloatToJpegBlob(floatImage, PREVIEW_JPEG_QUALITY);
    }
    const scale = PREVIEW_MAX_LONG_EDGE / longEdge;
    const width = Math.max(1, Math.round(floatImage.width * scale));
    const height = Math.max(1, Math.round(floatImage.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const source = document.createElement("canvas");
    source.width = floatImage.width;
    source.height = floatImage.height;
    const sourceCtx = source.getContext("2d");
    if (!sourceCtx) return null;
    const imageData = sourceCtx.createImageData(floatImage.width, floatImage.height);
    for (let i = 0, p = 0; i < floatImage.width * floatImage.height; i++, p += 4) {
      const [r, g, b] = srgbFloatToDisplayBytes(floatImage.data[p] ?? 0, floatImage.data[p + 1] ?? 0, floatImage.data[p + 2] ?? 0);
      imageData.data[p] = r;
      imageData.data[p + 1] = g;
      imageData.data[p + 2] = b;
      imageData.data[p + 3] = 255;
    }
    sourceCtx.putImageData(imageData, 0, 0);
    ctx.drawImage(source, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", PREVIEW_JPEG_QUALITY);
    });
  } catch {
    return null;
  }
}

export function usePhotoUpload(galleryId?: string, onUploadComplete?: () => void) {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadStats, setUploadStats] = useState({ completed: 0, total: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const uploadFile = async (
    file: File,
    onProgress: (loaded: number, total: number) => void
  ): Promise<void> => {
    if (!galleryId) throw new Error("No gallery selected");
    const contentType = mimeTypeForUpload(file.name, file.type);
    const previewBlobPromise = makeRasterPreviewBlob(file);
    const { uploadUrl, key } = await getR2UploadUrlAction(file.name, contentType);

    const xhr = new XMLHttpRequest();
    const promise = new Promise<void>((resolve, reject) => {
      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable) {
          onProgress(e.loaded, e.total);
        }
      });

      xhr.addEventListener("load", () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Failed to upload "${file.name}": status ${xhr.status}`));
        }
      });

      xhr.addEventListener("error", () => reject(new Error(`Network error uploading "${file.name}"`)));
      xhr.addEventListener("abort", () => reject(new Error(`Upload of "${file.name}" aborted`)));
    });

    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.send(file);

    const [, previewBlob] = await Promise.all([promise, previewBlobPromise]);

    let previewR2Key: string | undefined;
    if (previewBlob) {
      const previewName = file.name.replace(/\.[^.]+$/, "") + "-preview.jpg";
      const previewUpload = await getR2UploadUrlAction(previewName, "image/jpeg");
      const previewResponse = await fetch(previewUpload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: previewBlob,
      });
      if (previewResponse.ok) {
        previewR2Key = previewUpload.key;
      }
    }

    await sendPhotoAction({
      r2Key: key,
      galleryId,
      filename: file.name,
      sourceKind: isRawFilename(file.name) ? "raw" : "raster",
      previewR2Key,
    });
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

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
          { duration: Infinity }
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
    await Promise.all(workers).finally(() => {
      if (uploadCompleteTimer) {
        clearTimeout(uploadCompleteTimer);
        uploadCompleteTimer = undefined;
      }
      flushUploadComplete();
      setIsUploading(false);
      setProgress(0);
      setUploadStats({ completed: 0, total: 0 });
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (folderInputRef.current) folderInputRef.current.value = "";
    });
  };

  return {
    isUploading,
    progress,
    uploadStats,
    fileInputRef,
    folderInputRef,
    handleUpload,
    startUpload: () => fileInputRef.current?.click(),
    startFolderUpload: () => folderInputRef.current?.click(),
  };
}
