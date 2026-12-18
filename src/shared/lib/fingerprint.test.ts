import { describe, expect, it, vi } from 'vitest';
import { createFingerprintId, ensureFingerprint } from '@/shared/lib/fingerprint';

describe('fingerprint', () => {
  it('creates an id without randomUUID', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(7);
        return bytes;
      },
    });

    expect(createFingerprintId()).toBe('07'.repeat(16));
    vi.unstubAllGlobals();
  });

  it('reuses a stored fingerprint', () => {
    const getItem = vi.fn<() => string>(() => 'stored-id');
    const setItem = vi.fn<(key: string, value: string) => void>();
    vi.stubGlobal('localStorage', { getItem, setItem });

    expect(ensureFingerprint()).toBe('stored-id');
    expect(setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('replaces a stored fingerprint with invalid characters', () => {
    const getItem = vi.fn<() => string>(() => 'bad/id');
    const setItem = vi.fn<(key: string, value: string) => void>();
    vi.stubGlobal('localStorage', { getItem, setItem });
    vi.stubGlobal('crypto', {
      randomUUID: () => '550e8400-e29b-41d4-a716-446655440000',
    });

    expect(ensureFingerprint()).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(setItem).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('falls back when localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });

    const id = ensureFingerprint();
    expect(id.length).toBeGreaterThan(8);
    vi.unstubAllGlobals();
  });
});
