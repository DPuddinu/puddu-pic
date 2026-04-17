'use client';

import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import { useDebouncedCallback, useDebouncedValue } from '@mantine/hooks';

export function useSearchParamsDebounced(key: string, delay: number = 300) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  
  const initialValue = searchParams.get(key) || '';

  const setSearchValue = useDebouncedCallback((newValue: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newValue) {
      params.set(key, newValue);
    } else {
      params.delete(key);
    }
    
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, delay);

  return [initialValue, setSearchValue] as const;
}
