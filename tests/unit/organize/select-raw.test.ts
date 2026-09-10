import { describe, expect, it } from 'vitest';
import {
  defaultSelectRawFolderName,
  parseFilenameList,
  planSelectRaw,
} from '@/lib/organize/select-raw';

describe('select raw helpers', () => {
  it('parses newline and comma separated filename lists', () => {
    expect(parseFilenameList('a.jpg\nb.jpg, c.cr2 \n\n')).toEqual([
      'a.jpg',
      'b.jpg',
      'c.cr2',
    ]);
  });

  it('defaults destination folder to source name + selected', () => {
    expect(defaultSelectRawFolderName('summer')).toBe('summer selected');
    expect(defaultSelectRawFolderName('  ')).toBe('selected');
  });

  it('plans raw moves for selected stems from jpg names', () => {
    const raws = ['IMG_0001.cr2', 'IMG_0002.cr2', 'IMG_0003.nef'];
    const plan = planSelectRaw(['IMG_0001.JPG', 'IMG_0003.JPG'], raws);

    expect(plan).toEqual([
      { source: 'IMG_0001.cr2', matchedFrom: 'IMG_0001.JPG' },
      { source: 'IMG_0003.nef', matchedFrom: 'IMG_0003.JPG' },
    ]);
  });

  it('ignores selected names without a matching raw file', () => {
    const plan = planSelectRaw(['missing.jpg'], ['other.cr2']);
    expect(plan).toEqual([]);
  });
});
