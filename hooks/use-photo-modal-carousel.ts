import { useEffect, useLayoutEffect, useRef, useState } from 'react';

function clampIndex(index: number, length: number) {
  if (length <= 0) return 0;
  return Math.min(Math.max(0, index), length - 1);
}

function indexFromScroll(scrollLeft: number, width: number, length: number) {
  if (width <= 0 || length <= 0) return 0;
  return clampIndex(Math.round(scrollLeft / width), length);
}

interface UsePhotoModalCarouselOptions {
  readonly photoCount: number;
  readonly initialIndex: number;
  readonly isEditing: boolean;
  readonly onIndexChange?: (index: number) => void;
  readonly onClose: () => void;
  readonly onNearEnd?: () => void;
}

export function usePhotoModalCarousel({
  photoCount,
  initialIndex,
  isEditing,
  onIndexChange,
  onClose,
  onNearEnd,
}: UsePhotoModalCarouselOptions) {
  const [currentIndex, setCurrentIndex] = useState(() => clampIndex(initialIndex, photoCount));
  const scrollRef = useRef<HTMLDivElement>(null);
  const currentIndexRef = useRef(currentIndex);
  const committedIndexRef = useRef(currentIndex);
  const initialIndexRef = useRef(initialIndex);
  const photoCountRef = useRef(photoCount);
  const onIndexChangeRef = useRef(onIndexChange);
  const onCloseRef = useRef(onClose);
  const onNearEndRef = useRef(onNearEnd);
  const scrollRafRef = useRef(0);
  const nearEndRequestedForLengthRef = useRef(0);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    onIndexChangeRef.current = onIndexChange;
    onCloseRef.current = onClose;
    onNearEndRef.current = onNearEnd;
  }, [onIndexChange, onClose, onNearEnd]);

  useEffect(() => {
    photoCountRef.current = photoCount;
  }, [photoCount]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      left: currentIndexRef.current * el.clientWidth,
      behavior: 'instant',
    });
  }, [photoCount]);

  const scrollToIndex = (index: number, behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      left: index * el.clientWidth,
      behavior,
    });
  };

  const requestMoreIfNeeded = (index: number) => {
    const len = photoCountRef.current;
    if (len === 0) return;
    if (index < len - 3) return;
    if (nearEndRequestedForLengthRef.current === len) return;
    nearEndRequestedForLengthRef.current = len;
    onNearEndRef.current?.();
  };

  const commitIndex = (index: number, syncUrl: boolean) => {
    const nextIndex = clampIndex(index, photoCountRef.current);
    requestMoreIfNeeded(nextIndex);
    if (currentIndexRef.current !== nextIndex) {
      currentIndexRef.current = nextIndex;
      setCurrentIndex(nextIndex);
    }
    if (syncUrl && committedIndexRef.current !== nextIndex) {
      committedIndexRef.current = nextIndex;
      initialIndexRef.current = nextIndex;
      onIndexChangeRef.current?.(nextIndex);
    }
  };

  const goToIndexRef = useRef<(index: number, behavior?: ScrollBehavior) => void>(() => {});
  useEffect(() => {
    goToIndexRef.current = (index: number, behavior: ScrollBehavior = 'smooth') => {
      const len = photoCountRef.current;
      if (len === 0) return;
      const clamped = clampIndex(index, len);
      requestMoreIfNeeded(clamped);
      if (clamped === currentIndexRef.current && index > currentIndexRef.current) {
        return;
      }
      if (currentIndexRef.current !== clamped) {
        currentIndexRef.current = clamped;
        setCurrentIndex(clamped);
      }
      if (committedIndexRef.current !== clamped) {
        committedIndexRef.current = clamped;
        initialIndexRef.current = clamped;
        onIndexChangeRef.current?.(clamped);
      }
      const el = scrollRef.current;
      if (el) {
        el.scrollTo({
          left: clamped * el.clientWidth,
          behavior,
        });
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (initialIndexRef.current === initialIndex) return;
    initialIndexRef.current = initialIndex;
    const nextIndex = clampIndex(initialIndex, photoCountRef.current);
    committedIndexRef.current = nextIndex;
    currentIndexRef.current = nextIndex;
    setCurrentIndex(nextIndex);
    scrollToIndex(nextIndex, 'instant');
  }, [initialIndex]);

  useLayoutEffect(() => {
    scrollToIndex(currentIndexRef.current, 'instant');
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let scrollEndTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const supportsScrollEnd = 'onscrollend' in globalThis;

    const syncFromScroll = (syncUrl: boolean) => {
      const width = el.clientWidth;
      const newIndex = indexFromScroll(el.scrollLeft, width, photoCountRef.current);
      if (syncUrl) {
        const target = newIndex * width;
        if (width > 0 && Math.abs(el.scrollLeft - target) > 1) {
          el.scrollTo({ left: target, behavior: 'instant' });
        }
      }
      commitIndex(newIndex, syncUrl);
    };

    const handleScroll = () => {
      if (scrollRafRef.current) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = 0;
        syncFromScroll(false);
      });

      if (!supportsScrollEnd) {
        if (scrollEndTimer !== undefined) globalThis.clearTimeout(scrollEndTimer);
        scrollEndTimer = globalThis.setTimeout(() => {
          syncFromScroll(true);
        }, 120);
      }
    };

    const handleScrollEnd = () => {
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
      syncFromScroll(true);
    };

    const handleResize = () => {
      el.scrollTo({
        left: currentIndexRef.current * el.clientWidth,
        behavior: 'instant',
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditing) return;
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndexRef.current(currentIndexRef.current - 1);
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndexRef.current(currentIndexRef.current + 1);
      }
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    if (supportsScrollEnd) {
      el.addEventListener('scrollend', handleScrollEnd);
    }
    globalThis.addEventListener('resize', handleResize);
    globalThis.addEventListener('keydown', handleKeyDown);

    return () => {
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
      globalThis.clearTimeout(scrollEndTimer);
      el.removeEventListener('scroll', handleScroll);
      if (supportsScrollEnd) {
        el.removeEventListener('scrollend', handleScrollEnd);
      }
      globalThis.removeEventListener('resize', handleResize);
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [isEditing]);

  const handlePrev = () => goToIndexRef.current(currentIndexRef.current - 1);
  const handleNext = () => goToIndexRef.current(currentIndexRef.current + 1);

  return {
    scrollRef,
    currentIndex,
    handlePrev,
    handleNext,
  };
}
