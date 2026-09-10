import { describe, expect, it } from 'vitest';
import {
  findCompanionRaw,
  getStem,
  isJpegFilename,
  listRawFilenames,
} from '@/lib/organize/stems';

describe('organize stems', () => {
  it('extracts filename stems case-insensitively for extensions', () => {
    expect(getStem('IMG_0001.JPG')).toBe('IMG_0001');
    expect(getStem('vacation.cr3')).toBe('vacation');
    expect(getStem('no-extension')).toBe('no-extension');
  });

  it('detects jpeg filenames', () => {
    expect(isJpegFilename('a.JPG')).toBe(true);
    expect(isJpegFilename('a.jpeg')).toBe(true);
    expect(isJpegFilename('a.png')).toBe(false);
    expect(isJpegFilename('a.cr2')).toBe(false);
  });

  it('lists raw filenames from a mixed directory listing', () => {
    expect(
      listRawFilenames(['a.jpg', 'a.cr2', 'b.nef', 'notes.txt', 'c.dng'])
    ).toEqual(['a.cr2', 'b.nef', 'c.dng']);
  });

  it('finds companion raw files by stem regardless of extension case', () => {
    const files = ['IMG_0001.JPG', 'img_0001.cr2', 'IMG_0002.NEF', 'other.jpg'];
    expect(findCompanionRaw('IMG_0001.JPG', files)).toBe('img_0001.cr2');
    expect(findCompanionRaw('other.jpg', files)).toBeNull();
  });
});
