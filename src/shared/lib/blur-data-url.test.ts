import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlurDataUrl, isBlurDataUrl } from './blur-data-url';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createBlurDataUrl', () => {
  it('draws a 10px-long jpeg and returns that data url', async () => {
    const drawImage = vi.fn<() => void>();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high' as const,
        drawImage,
      }),
      toDataURL: () => 'data:image/jpeg;base64,tiny',
    };
    vi.stubGlobal('document', {
      createElement: () => canvas,
    });
    vi.stubGlobal(
      'createImageBitmap',
      async () =>
        ({
          width: 400,
          height: 200,
          close: () => {},
        }) as ImageBitmap,
    );

    const url = await createBlurDataUrl(new Blob(['photo'], { type: 'image/jpeg' }));

    expect(url).toBe('data:image/jpeg;base64,tiny');
    expect(canvas.width).toBe(10);
    expect(canvas.height).toBe(5);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 10, 5);
    expect(isBlurDataUrl(url ?? '')).toBe(true);
  });

  it('returns undefined when the file cannot be decoded', async () => {
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('decode failed');
    });

    await expect(createBlurDataUrl(new Blob(['raw']))).resolves.toBeUndefined();
  });

  it('rejects a data url that is not a small jpeg', () => {
    expect(isBlurDataUrl('data:image/png;base64,abc')).toBe(false);
    expect(isBlurDataUrl(`data:image/jpeg;base64,${'a'.repeat(5000)}`)).toBe(false);
  });
});
