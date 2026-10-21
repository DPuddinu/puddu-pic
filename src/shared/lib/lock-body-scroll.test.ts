import { afterEach, describe, expect, it, vi } from 'vitest';
import { lockBodyScroll } from '@/shared/lib/lock-body-scroll';

describe('lockBodyScroll', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pins the body and restores the original scroll position', () => {
    const htmlStyle: Record<string, string> = {};
    const bodyStyle: Record<string, string> = {
      overflow: '',
      position: '',
      top: '',
      left: '',
      right: '',
      width: '',
      paddingRight: '',
    };
    const scrollTo = vi.fn<(options: { top: number; left: number; behavior: string }) => void>();

    vi.stubGlobal('document', {
      documentElement: { style: htmlStyle, clientWidth: 1008 },
      body: { style: bodyStyle },
    });
    vi.stubGlobal('window', {
      innerWidth: 1024,
      scrollTo,
    });

    const unlock = lockBodyScroll(1840);

    expect(bodyStyle.position).toBe('fixed');
    expect(bodyStyle.top).toBe('-1840px');
    expect(bodyStyle.left).toBe('0');
    expect(bodyStyle.right).toBe('0');
    expect(bodyStyle.width).toBe('100%');
    expect(bodyStyle.overflow).toBe('hidden');
    expect(bodyStyle.paddingRight).toBe('16px');

    unlock();

    expect(bodyStyle.position).toBe('');
    expect(bodyStyle.top).toBe('');
    expect(bodyStyle.overflow).toBe('');
    expect(bodyStyle.paddingRight).toBe('');
    expect(scrollTo).toHaveBeenCalledWith({ top: 1840, left: 0, behavior: 'instant' });
  });
});
