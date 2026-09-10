import { describe, expect, it } from 'vitest';
import {
  listJpegFilenames,
  planDeleteForJpeg,
} from '@/lib/organize/sync-raw';

describe('sync raw culling helpers', () => {
  it('lists jpeg files sorted alphabetically', () => {
    expect(
      listJpegFilenames(['b.JPG', 'a.jpeg', 'c.cr2', 'd.png'])
    ).toEqual(['a.jpeg', 'b.JPG']);
  });

  it('plans deletion of jpeg and matching raw', () => {
    const files = ['keep.jpg', 'keep.cr2', 'drop.JPG', 'drop.NEF', 'other.txt'];
    expect(planDeleteForJpeg('drop.JPG', files)).toEqual({
      jpeg: 'drop.JPG',
      raw: 'drop.NEF',
    });
  });

  it('plans jpeg-only deletion when no raw companion exists', () => {
    const files = ['solo.jpg', 'solo.png'];
    expect(planDeleteForJpeg('solo.jpg', files)).toEqual({
      jpeg: 'solo.jpg',
      raw: null,
    });
  });
});
