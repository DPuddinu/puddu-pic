import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  compressImageFile,
  isCompressibleImage,
  planCompressTargets,
} from '@/lib/organize/compress';

describe('compress helpers', () => {
  it('detects compressible raster images', () => {
    expect(isCompressibleImage('photo.jpg')).toBe(true);
    expect(isCompressibleImage('photo.JPEG')).toBe(true);
    expect(isCompressibleImage('photo.png')).toBe(true);
    expect(isCompressibleImage('photo.cr2')).toBe(false);
    expect(isCompressibleImage('readme.txt')).toBe(false);
  });

  it('plans output paths inside a destination folder', () => {
    expect(
      planCompressTargets(['a.jpg', 'b.cr2', 'c.png'], 'compressed')
    ).toEqual([
      { source: 'a.jpg', destination: 'compressed/a.jpg' },
      { source: 'c.png', destination: 'compressed/c.png' },
    ]);
  });

  it('compresses an image to a smaller jpeg file', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'organize-compress-'));
    const inputPath = path.join(tempDir, 'input.png');
    const outputPath = path.join(tempDir, 'output.jpg');

    await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 120, g: 80, b: 200 },
      },
    })
      .png()
      .toFile(inputPath);

    const inputStat = await fs.stat(inputPath);
    await compressImageFile(inputPath, outputPath, {
      quality: 60,
      maxLongEdge: 800,
    });

    const outputStat = await fs.stat(outputPath);
    const metadata = await sharp(outputPath).metadata();

    expect(outputStat.size).toBeLessThan(inputStat.size);
    expect(metadata.width).toBeLessThanOrEqual(800);
    expect(metadata.height).toBeLessThanOrEqual(800);
  });
});
