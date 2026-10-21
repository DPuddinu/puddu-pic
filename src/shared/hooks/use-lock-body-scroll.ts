'use client';

import { useLayoutEffect } from 'react';
import { lockBodyScroll } from '@/shared/lib/lock-body-scroll';

export function useLockBodyScroll(scrollY: number) {
  useLayoutEffect(() => {
    return lockBodyScroll(scrollY);
  }, [scrollY]);
}
