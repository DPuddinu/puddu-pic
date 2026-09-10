import sharp from 'sharp';

export type CompressOptions = {
  quality: number;
  maxLongEdge?: number;
};

export {
  isCompressibleImage,
  planCompressTargets,
  type CompressTarget,
} from '@/lib/organize/compress-browser';

function extensionOf(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? '';
}

export async function compressImageFile(
  inputPath: string,
  outputPath: string,
  options: CompressOptions
): Promise<void> {
  let pipeline = sharp(inputPath).rotate();

  if (options.maxLongEdge) {
    pipeline = pipeline.resize({
      width: options.maxLongEdge,
      height: options.maxLongEdge,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  const ext = extensionOf(outputPath);
  if (ext === 'png') {
    await pipeline.png({ quality: options.quality, compressionLevel: 9 }).toFile(outputPath);
    return;
  }

  await pipeline
    .jpeg({
      quality: options.quality,
      mozjpeg: true,
    })
    .toFile(
      outputPath.endsWith('.jpg') || outputPath.endsWith('.jpeg')
        ? outputPath
        : `${outputPath}.jpg`
    );
}
