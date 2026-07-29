import { describe, expect, it, vi } from 'vitest';
import { recoverPreviewRenderer, restorePreviewAfterResume } from '@/lib/photo-editor/gpu-recovery';

describe('gpu-recovery', () => {
  it('force-rebuilds even when the existing renderer reports a live context', () => {
    const destroy = vi.fn();
    const existing = {
      isContextLost: () => false,
      destroy,
    };

    const canvas = {
      width: 64,
      height: 64,
      getContext: () => null,
    } as unknown as HTMLCanvasElement;

    const backup = {
      kind: 'float' as const,
      data: new Float32Array(4),
      width: 1,
      height: 1,
    };

    const recovered = recoverPreviewRenderer({
      canvas,
      backup,
      existing: existing as never,
      force: true,
    });

    expect(destroy).toHaveBeenCalledOnce();
    expect(recovered).toBeNull();
  });

  it('restorePreviewAfterResume always forces a rebuild', () => {
    const destroy = vi.fn();
    const existing = {
      isContextLost: () => false,
      destroy,
    };

    const canvas = {
      width: 64,
      height: 64,
      getContext: () => null,
    } as unknown as HTMLCanvasElement;

    restorePreviewAfterResume({
      canvas,
      backup: {
        kind: 'float',
        data: new Float32Array(4),
        width: 1,
        height: 1,
      },
      existing: existing as never,
    });

    expect(destroy).toHaveBeenCalledOnce();
  });
});
