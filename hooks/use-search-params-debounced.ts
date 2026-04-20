'use client';

import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useDebouncedCallback } from '@mantine/hooks';

export function useSearchParamsDebounced(key: string, delay: number = 200) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  
  const urlValue = searchParams.get(key) || '';
  const [value, setValue] = useState(urlValue);
  const [prevUrlValue, setPrevUrlValue] = useState(urlValue);

  if (urlValue !== prevUrlValue) {
    setPrevUrlValue(urlValue);
    setValue(urlValue);
  }

  const debouncedSetURL = useDebouncedCallback((newValue: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newValue) {
      params.set(key, newValue);
    } else {
      params.delete(key);
    }
    
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, delay);

  const onChange = useCallback((newValue: string) => {
    setValue(newValue);
    debouncedSetURL(newValue);
  }, [debouncedSetURL]);

  return [value, onChange] as const;
}
