'use client';

import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useState, useRef, useOptimistic, useLayoutEffect } from 'react';
import { StarRating } from './star-rating';
import { usePhotoStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ratePhotoAction, updatePhotoColorAction } from '@/actions/photos';
import { getNextOptimisticRatingState } from '@/lib/rating';

const SELECTION_COLORS = [
  { name: 'red', class: 'bg-red-500' },
  { name: 'orange', class: 'bg-orange-500' },
  { name: 'yellow', class: 'bg-yellow-400' },
  { name: 'green', class: 'bg-emerald-500' },
  { name: 'blue', class: 'bg-blue-500' },
];

const KEEP_RADIUS = 5;
const PRIORITY_RADIUS = 2;
const RENDER_ALL_LIMIT = 36;
const MODAL_IMAGE_SIZES = '100vw';
const MODAL_IMAGE_QUALITY = 75;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_EPS = 0.02;
const DOUBLE_TAP_ZOOM = 2;
const DOUBLE_TAP_DELAY_MS = 300;
const DOUBLE_TAP_DISTANCE_PX = 30;
const TAP_MOVE_THRESHOLD_PX = 10;

interface Photo {
  id: string;
  imageUrl: string;
  avgRating: number;
  userRating: number;
  totalRatings: number;
  color?: string;
  caption?: string;
  filename?: string;
}

interface PhotoModalProps {
  readonly photos: readonly Photo[];
  readonly initialIndex: number;
  readonly onClose: () => void;
  readonly onPhotoRated?: (photoId: string, rating: { avgRating: number; totalRatings: number; userRating: number }) => void;
  readonly onPhotoColorChanged?: (photoId: string, color: { color?: string } | null) => void;
  readonly onIndexChange?: (index: number) => void;
  readonly onNearEnd?: () => void;
}

interface ModalSlideProps {
  readonly photo: Photo;
  readonly shouldRender: boolean;
  readonly priority: boolean;
  readonly isActive: boolean;
  readonly onZoomChange: (zoomed: boolean) => void;
}

function clampZoom(scale: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

function touchDistance(a: Touch, b: Touch) {
  return Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
}

function touchMidpoint(a: Touch, b: Touch) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

function clampPan(scale: number, x: number, y: number, width: number, height: number) {
  if (scale <= 1 + ZOOM_EPS) return { x: 0, y: 0 };
  const maxX = ((scale - 1) * width) / 2;
  const maxY = ((scale - 1) * height) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

function ModalSlide({ photo, shouldRender, priority, isActive, onZoomChange }: ModalSlideProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const xRef = useRef(0);
  const yRef = useRef(0);
  const pinchRef = useRef<{
    distance: number;
    scale: number;
    x: number;
    y: number;
  } | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const singleTouchRef = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const onZoomChangeRef = useRef(onZoomChange);
  const [touchLocked, setTouchLocked] = useState(false);

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange;
  }, [onZoomChange]);

  function applyTransform() {
    const el = contentRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${xRef.current}px, ${yRef.current}px, 0) scale(${scaleRef.current})`;
  }

  function reportZoom() {
    const zoomed = scaleRef.current > 1 + ZOOM_EPS;
    setTouchLocked(zoomed);
    onZoomChangeRef.current(zoomed);
  }

  function resetZoom(notify: boolean) {
    scaleRef.current = 1;
    xRef.current = 0;
    yRef.current = 0;
    pinchRef.current = null;
    panRef.current = null;
    singleTouchRef.current = null;
    lastTapRef.current = null;
    applyTransform();
    setTouchLocked(false);
    if (notify) onZoomChangeRef.current(false);
  }

  function toggleZoomAtPoint(clientX: number, clientY: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;

    if (scaleRef.current > 1 + ZOOM_EPS) {
      resetZoom(true);
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const offsetX = clientX - rect.left - rect.width / 2;
    const offsetY = clientY - rect.top - rect.height / 2;
    const nextScale = clampZoom(DOUBLE_TAP_ZOOM);
    const focalX = (offsetX - xRef.current) / scaleRef.current;
    const focalY = (offsetY - yRef.current) / scaleRef.current;

    scaleRef.current = nextScale;
    xRef.current = offsetX - focalX * nextScale;
    yRef.current = offsetY - focalY * nextScale;

    const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
    xRef.current = clamped.x;
    yRef.current = clamped.y;
    applyTransform();
    reportZoom();
  }

  function handleTap(clientX: number, clientY: number) {
    const now = Date.now();
    const lastTap = lastTapRef.current;

    if (
      lastTap &&
      now - lastTap.time < DOUBLE_TAP_DELAY_MS &&
      Math.hypot(clientX - lastTap.x, clientY - lastTap.y) < DOUBLE_TAP_DISTANCE_PX
    ) {
      toggleZoomAtPoint(clientX, clientY);
      lastTapRef.current = null;
      return;
    }

    lastTapRef.current = { time: now, x: clientX, y: clientY };
  }

  useEffect(() => {
    if (!isActive) resetZoom(false);
  }, [isActive]);

  useEffect(() => {
    if (!shouldRender || !isActive) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const settlePan = () => {
      const rect = viewport.getBoundingClientRect();
      const next = clampPan(scaleRef.current, xRef.current, yRef.current, rect.width, rect.height);
      xRef.current = next.x;
      yRef.current = next.y;
      if (scaleRef.current <= 1 + ZOOM_EPS) {
        scaleRef.current = 1;
        xRef.current = 0;
        yRef.current = 0;
      }
      applyTransform();
      reportZoom();
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        const a = event.touches.item(0);
        const b = event.touches.item(1);
        if (!a || !b) return;
        singleTouchRef.current = null;
        lastTapRef.current = null;
        setTouchLocked(true);
        onZoomChangeRef.current(true);
        pinchRef.current = {
          distance: touchDistance(a, b),
          scale: scaleRef.current,
          x: xRef.current,
          y: yRef.current,
        };
        panRef.current = null;
        return;
      }

      if (event.touches.length === 1) {
        const t = event.touches.item(0);
        if (!t) return;
        singleTouchRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          moved: false,
        };

        if (scaleRef.current > 1 + ZOOM_EPS) {
          pinchRef.current = null;
          panRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            originX: xRef.current,
            originY: yRef.current,
          };
        }
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length === 2 && pinchRef.current) {
        event.preventDefault();
        const a = event.touches.item(0);
        const b = event.touches.item(1);
        if (!a || !b) return;

        const pinch = pinchRef.current;
        if (pinch.distance <= 0) return;

        const nextScale = clampZoom(pinch.scale * (touchDistance(a, b) / pinch.distance));
        const mid = touchMidpoint(a, b);
        const rect = viewport.getBoundingClientRect();
        const offsetX = mid.x - rect.left - rect.width / 2;
        const offsetY = mid.y - rect.top - rect.height / 2;
        const focalX = (offsetX - pinch.x) / pinch.scale;
        const focalY = (offsetY - pinch.y) / pinch.scale;

        scaleRef.current = nextScale;
        xRef.current = offsetX - focalX * nextScale;
        yRef.current = offsetY - focalY * nextScale;

        const clamped = clampPan(nextScale, xRef.current, yRef.current, rect.width, rect.height);
        xRef.current = clamped.x;
        yRef.current = clamped.y;
        applyTransform();
        reportZoom();
        return;
      }

      if (event.touches.length === 1 && panRef.current && scaleRef.current > 1 + ZOOM_EPS) {
        event.preventDefault();
        const t = event.touches.item(0);
        if (!t) return;
        if (singleTouchRef.current) {
          const dx = t.clientX - singleTouchRef.current.startX;
          const dy = t.clientY - singleTouchRef.current.startY;
          if (Math.hypot(dx, dy) > TAP_MOVE_THRESHOLD_PX) {
            singleTouchRef.current.moved = true;
          }
        }
        const pan = panRef.current;
        const rect = viewport.getBoundingClientRect();
        const next = clampPan(
          scaleRef.current,
          pan.originX + (t.clientX - pan.startX),
          pan.originY + (t.clientY - pan.startY),
          rect.width,
          rect.height
        );
        xRef.current = next.x;
        yRef.current = next.y;
        applyTransform();
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) {
        pinchRef.current = null;
      }
      if (event.touches.length === 0) {
        const touch = event.changedTouches.item(0);
        if (touch && singleTouchRef.current && !singleTouchRef.current.moved) {
          handleTap(touch.clientX, touch.clientY);
        }
        singleTouchRef.current = null;
        panRef.current = null;
        settlePan();
      } else if (event.touches.length === 1 && scaleRef.current > 1 + ZOOM_EPS) {
        const t = event.touches.item(0);
        if (!t) return;
        singleTouchRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          moved: false,
        };
        panRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          originX: xRef.current,
          originY: yRef.current,
        };
      }
    };

    const onDoubleClick = (event: MouseEvent) => {
      event.preventDefault();
      toggleZoomAtPoint(event.clientX, event.clientY);
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd);
    viewport.addEventListener('touchcancel', onTouchEnd);
    viewport.addEventListener('dblclick', onDoubleClick);

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
      viewport.removeEventListener('dblclick', onDoubleClick);
    };
  }, [shouldRender, isActive, photo.id]);

  if (!shouldRender) {
    return <div className='relative size-full shrink-0 snap-center snap-always bg-black' />;
  }

  return (
    <div className='relative size-full shrink-0 snap-center snap-always bg-black'>
      <div
        ref={viewportRef}
        className={cn('absolute inset-4 overflow-hidden', touchLocked ? 'touch-none' : 'touch-pan-x')}
      >
        <div ref={contentRef} className='relative size-full origin-center will-change-transform'>
          <Image
            src={photo.imageUrl}
            alt={photo.caption || photo.filename || 'Photo'}
            fill
            sizes={MODAL_IMAGE_SIZES}
            quality={MODAL_IMAGE_QUALITY}
            priority={priority}
            className='object-contain object-center pointer-events-none'
            draggable={false}
          />
        </div>
      </div>
    </div>
  );
}

function clampIndex(index: number, length: number) {
  if (length <= 0) return 0;
  return Math.min(Math.max(0, index), length - 1);
}

function indexFromScroll(scrollLeft: number, width: number, length: number) {
  if (width <= 0 || length <= 0) return 0;
  return clampIndex(Math.round(scrollLeft / width), length);
}

function PhotoModalChrome({
  currentPhoto,
  fingerprint,
  onClose,
  onPrev,
  onNext,
  onRate,
  onColorSelect,
  children,
}: {
  readonly currentPhoto: Photo;
  readonly fingerprint: string | null;
  readonly onClose: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onRate: (rating: number) => void;
  readonly onColorSelect: (color: string) => void;
  readonly children: React.ReactNode;
}) {
  return (
    <div className='fixed inset-0 z-100 flex items-center justify-center bg-black photo-modal-open group/modal'>
      <button
        type='button'
        onClick={onClose}
        aria-label='Close photo'
        className='absolute top-6 right-6 z-110 p-2.5 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10'
      >
        <X className='size-6' />
      </button>

      <div className='relative flex size-full min-w-0 items-center justify-center overflow-hidden'>
        <button
          type='button'
          onClick={onPrev}
          aria-label='Previous photo'
          className='absolute left-4 md:left-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-opacity cursor-pointer'
        >
          <ChevronLeft className='size-6 md:size-8' />
        </button>

        {children}

        <div className='absolute bottom-4 md:bottom-10 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 z-110'>
          <div className='flex flex-col items-center gap-2.5 p-4 bg-black/70 rounded-3xl border border-white/10 shadow-2xl'>
            <div className='flex items-center justify-between gap-3 w-full'>
              <StarRating
                rating={currentPhoto.userRating || currentPhoto.avgRating}
                onRate={onRate}
                interactive={!!fingerprint}
                size='sm'
              />
              <div className='flex gap-3'>
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type='button'
                    onClick={() => onColorSelect(c.name)}
                    className={cn(
                      'size-3 rounded-full transition-all hover:scale-125 active:scale-95',
                      c.class,
                      currentPhoto.color === c.name ? 'ring-2 ring-offset-2 ring-white scale-110' : 'opacity-40 hover:opacity-100'
                    )}
                    title={`Mark as ${c.name}`}
                    aria-label={`Mark as ${c.name}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          type='button'
          onClick={onNext}
          aria-label='Next photo'
          className='absolute right-4 md:right-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-opacity cursor-pointer'
        >
          <ChevronRight className='size-6 md:size-8' />
        </button>
      </div>
    </div>
  );
}

export function PhotoModal({ photos, initialIndex, onClose, onPhotoRated, onPhotoColorChanged, onIndexChange, onNearEnd }: PhotoModalProps) {
  const [currentIndex, setCurrentIndex] = useState(() => clampIndex(initialIndex, photos.length));
  const [isZoomed, setIsZoomed] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const currentIndexRef = useRef(currentIndex);
  const committedIndexRef = useRef(currentIndex);
  const initialIndexRef = useRef(initialIndex);
  const photoCountRef = useRef(photos.length);
  const onIndexChangeRef = useRef(onIndexChange);
  const onCloseRef = useRef(onClose);
  const onNearEndRef = useRef(onNearEnd);
  const scrollRafRef = useRef(0);
  const nearEndRequestedForLengthRef = useRef(0);

  const fingerprint = usePhotoStore((state) => state.fingerprint);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
    setIsZoomed(false);
  }, [currentIndex]);

  useEffect(() => {
    onIndexChangeRef.current = onIndexChange;
    onCloseRef.current = onClose;
    onNearEndRef.current = onNearEnd;
  }, [onIndexChange, onClose, onNearEnd]);

  const [optimisticPhotos, setOptimisticPhotos] = useOptimistic(
    photos,
    (
      state,
      action:
        | { type: 'rate'; id: string; value: number }
        | { type: 'rateConfirmed'; id: string; value: { avgRating: number; totalRatings: number; userRating: number } }
        | { type: 'color'; id: string; value: string | undefined }
    ) => {
      return state.map((p) => {
        if (p.id !== action.id) return p;
        if (action.type === 'rate') {
          const next = getNextOptimisticRatingState(
            {
              avgRating: p.avgRating,
              totalRatings: p.totalRatings,
              userRating: p.userRating,
            },
            action.value
          );
          return { ...p, ...next };
        }
        if (action.type === 'rateConfirmed') {
          return { ...p, ...action.value };
        }
        if (action.type === 'color') {
          return { ...p, color: action.value };
        }
        return p;
      });
    }
  );

  const photoCount = optimisticPhotos.length;
  const renderAll = photoCount <= RENDER_ALL_LIMIT;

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
  }, []);

  const handlePrev = () => goToIndexRef.current(currentIndexRef.current - 1);
  const handleNext = () => goToIndexRef.current(currentIndexRef.current + 1);

  const currentPhoto = optimisticPhotos[currentIndex];

  const handleRate = async (newRating: number) => {
    if (!fingerprint || !currentPhoto) return;
    setOptimisticPhotos({ type: 'rate', id: currentPhoto.id, value: newRating });
    const result = await ratePhotoAction({
      photoId: currentPhoto.id,
      rating: newRating,
      clientFingerprint: fingerprint
    });
    setOptimisticPhotos({ type: 'rateConfirmed', id: currentPhoto.id, value: result });
    onPhotoRated?.(currentPhoto.id, result);
  };

  const handleColorSelect = async (newColor: string) => {
    if (!currentPhoto) return;
    const value = currentPhoto.color === newColor ? undefined : newColor;
    setOptimisticPhotos({ type: 'color', id: currentPhoto.id, value });
    onPhotoColorChanged?.(currentPhoto.id, { color: value });
    const result = await updatePhotoColorAction(currentPhoto.id, value);
    onPhotoColorChanged?.(currentPhoto.id, result);
  };

  if (!currentPhoto) return null;

  return (
    <PhotoModalChrome
      currentPhoto={currentPhoto}
      fingerprint={fingerprint}
      onClose={onClose}
      onPrev={handlePrev}
      onNext={handleNext}
      onRate={handleRate}
      onColorSelect={handleColorSelect}
    >
      <section
        ref={scrollRef}
        aria-label='Photo carousel'
        className={cn(
          'grid size-full min-w-0 grid-flow-col auto-cols-[100%] overscroll-x-contain snap-x snap-mandatory no-scrollbar select-none',
          isZoomed ? 'overflow-hidden touch-none' : 'overflow-x-auto touch-pan-x'
        )}
      >
        {optimisticPhotos.map((photo, index) => {
          const distance = Math.abs(index - currentIndex);
          const shouldRender = renderAll || distance <= KEEP_RADIUS;
          const priority = distance <= PRIORITY_RADIUS;

          return (
            <ModalSlide
              key={photo.id}
              photo={photo}
              shouldRender={shouldRender}
              priority={priority}
              isActive={index === currentIndex}
              onZoomChange={setIsZoomed}
            />
          );
        })}
      </section>
    </PhotoModalChrome>
  );
}
