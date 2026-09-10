import { describe, expect, it } from 'vitest';
import { defaultMoveRawFolderName, planMoveRaw } from '@/lib/organize/move-raw';

describe('defaultMoveRawFolderName', () => {
  it('appends RAW to the source folder name', () => {
    expect(defaultMoveRawFolderName('summer')).toBe('summer RAW');
  });

  it('falls back to RAW when the source name is blank', () => {
    expect(defaultMoveRawFolderName('   ')).toBe('RAW');
  });
});

describe('planMoveRaw', () => {
  it('plans moves for every raw file into the default RAW subfolder', () => {
    const plan = planMoveRaw(['a.jpg', 'a.cr2', 'b.nef', 'notes.txt']);

    expect(plan).toEqual([
      { source: 'a.cr2', destination: 'RAW/a.cr2' },
      { source: 'b.nef', destination: 'RAW/b.nef' },
    ]);
  });

  it('supports a custom target folder name', () => {
    const plan = planMoveRaw(['x.arw'], { targetFolder: 'summer RAW' });

    expect(plan).toEqual([{ source: 'x.arw', destination: 'summer RAW/x.arw' }]);
  });

  it('skips raw files already inside the target folder', () => {
    const plan = planMoveRaw(['RAW/a.cr2', 'b.cr2', 'a.jpg']);

    expect(plan).toEqual([{ source: 'b.cr2', destination: 'RAW/b.cr2' }]);
  });
});
