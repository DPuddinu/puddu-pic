export type BrowserCompressOptions = {
  quality: number;
  maxLongEdge?: number;
  concurrency?: number;
};

export type CompressTarget = {
  source: string;
  destination: string;
};

const COMPRESSIBLE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'avif']);

function extensionOf(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? 'jpg';
}

function basename(filename: string): string {
  const normalized = filename.replaceAll('\\', '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] ?? filename;
}

function outputNameFor(sourceName: string): string {
  const stem = sourceName.includes('.')
    ? sourceName.slice(0, sourceName.lastIndexOf('.'))
    : sourceName;
  return `${stem}.jpg`;
}

export function isCompressibleImage(filename: string): boolean {
  return COMPRESSIBLE_EXTENSIONS.has(extensionOf(filename));
}

export function planCompressTargets(
  filenames: readonly string[],
  destinationFolder: string
): CompressTarget[] {
  return filenames
    .filter((name) => isCompressibleImage(name))
    .map((source) => ({
      source,
      destination: `${destinationFolder}/${basename(source)}`,
    }));
}

export function defaultCompressConcurrency(): number {
  if (typeof navigator === 'undefined') return 4;
  return Math.max(2, Math.min(navigator.hardwareConcurrency || 4, 8));
}

async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      const item = items[index];
      if (item === undefined) return;
      results[index] = await mapper(item, index);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function scaledSize(
  width: number,
  height: number,
  maxLongEdge: number | undefined
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  const scale =
    maxLongEdge && longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function bitmapToJpegBlob(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  quality: number
): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas not available');
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type: 'image/jpeg', quality });
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas not available');
  context.drawImage(bitmap, 0, 0, width, height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) {
          reject(new Error('Compression failed'));
          return;
        }
        resolve(result);
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressImageBlob(
  file: File,
  options: BrowserCompressOptions
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = scaledSize(
      bitmap.width,
      bitmap.height,
      options.maxLongEdge
    );
    const quality = Math.min(1, Math.max(0.01, options.quality / 100));
    return await bitmapToJpegBlob(bitmap, width, height, quality);
  } finally {
    bitmap.close();
  }
}

export function compressedOutputName(sourceName: string): string {
  return outputNameFor(sourceName);
}

export async function executeCompressInDirectory(
  sourceDirectory: FileSystemDirectoryHandle,
  destinationDirectory: FileSystemDirectoryHandle,
  sourceNames: readonly string[],
  options: BrowserCompressOptions
): Promise<string[]> {
  const concurrency = options.concurrency ?? defaultCompressConcurrency();

  return mapPool(sourceNames, concurrency, async (sourceName) => {
    const handle = await sourceDirectory.getFileHandle(sourceName);
    const file = await handle.getFile();
    const blob = await compressImageBlob(file, options);
    const outputName = compressedOutputName(sourceName);
    const destHandle = await destinationDirectory.getFileHandle(outputName, {
      create: true,
    });
    const writable = await destHandle.createWritable();
    try {
      await writable.write(blob);
    } finally {
      await writable.close();
    }
    return outputName;
  });
}
