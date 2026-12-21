'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ImageOff } from 'lucide-react';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';
import { cn } from '@/shared/lib/utils';

type RemoteImagePhase = 'loading' | 'retrying' | 'failed';

interface RemoteImageProps {
  readonly src: string;
  readonly alt: string;
  readonly sizes: string;
  readonly quality?: number;
  readonly priority?: boolean;
  readonly draggable?: boolean;
  readonly className?: string;
  readonly blurDataUrl?: string;
  readonly tone?: 'default' | 'inverse';
  readonly skeleton?: boolean;
  readonly onFailedChange?: (failed: boolean) => void;
}

export function useRemoteImageFailure(src: string) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return {
    failed: failedSrc === src,
    onFailedChange: (failed: boolean) => {
      setFailedSrc(failed ? src : null);
    },
  };
}

function acceptedBlurDataUrl(blurDataUrlProp: string | undefined) {
  if (!blurDataUrlProp || !isBlurDataUrl(blurDataUrlProp)) return undefined;
  return blurDataUrlProp;
}

function galleryImageNeedsCookies(src: string) {
  return src.startsWith('/api/gallery/image/');
}

function remoteImageIsPending(
  skeleton: boolean,
  blurDataUrl: string | undefined,
  loaded: boolean,
  phase: RemoteImagePhase,
) {
  return skeleton && blurDataUrl === undefined && !loaded && phase !== 'failed';
}

function remoteImageClassName(
  className: string | undefined,
  loaded: boolean,
  blurDataUrl: string | undefined,
) {
  return cn(
    className,
    'transition-[opacity,scale] duration-300 ease-out-strong',
    !loaded && blurDataUrl === undefined && 'opacity-0',
  );
}

function RemoteImageFailure({
  inverse,
  onRetry,
}: {
  readonly inverse: boolean;
  readonly onRetry: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        'absolute inset-0 z-3 flex cursor-pointer flex-col items-center justify-center gap-3 px-6 text-center outline-none focus-visible:ring-2 focus-visible:ring-primary',
        inverse ? 'text-white' : 'bg-muted text-foreground/80 hover:text-foreground',
      )}
      aria-label={inverse ? 'Could not load this photo. Retry photo' : 'Retry photo'}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onRetry();
      }}
    >
      <ImageOff className="size-5" aria-hidden />
      {inverse ? <span className="text-sm font-medium">Could not load this photo</span> : null}
    </button>
  );
}

export function RemoteImage({
  src,
  alt,
  sizes,
  quality = 90,
  priority,
  draggable,
  className,
  blurDataUrl: blurDataUrlProp,
  tone = 'default',
  skeleton = true,
  onFailedChange,
}: RemoteImageProps) {
  const [trackedSrc, setTrackedSrc] = useState(src);
  const [phase, setPhase] = useState<RemoteImagePhase>('loading');
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  if (trackedSrc !== src) {
    setTrackedSrc(src);
    setPhase('loading');
    setLoaded(false);
    setAttempt(0);
  }

  const inverse = tone === 'inverse';
  const blurDataUrl = acceptedBlurDataUrl(blurDataUrlProp);

  const handleError = () => {
    setLoaded(false);
    if (phase === 'loading') {
      setPhase('retrying');
      setAttempt((current) => current + 1);
      return;
    }
    setPhase('failed');
    onFailedChange?.(true);
  };

  const retry = () => {
    setLoaded(false);
    setPhase('retrying');
    setAttempt((current) => current + 1);
    onFailedChange?.(false);
  };

  return (
    <div className="absolute inset-0">
      {remoteImageIsPending(skeleton, blurDataUrl, loaded, phase) ? (
        <div className="absolute inset-0 skeleton" />
      ) : null}
      {src && phase !== 'failed' ? (
        <Image
          key={attempt}
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          quality={quality}
          priority={priority}
          draggable={draggable}
          unoptimized={galleryImageNeedsCookies(src)}
          {...(blurDataUrl ? { placeholder: 'blur' as const, blurDataURL: blurDataUrl } : {})}
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={remoteImageClassName(className, loaded, blurDataUrl)}
        />
      ) : null}
      {phase === 'failed' ? <RemoteImageFailure inverse={inverse} onRetry={retry} /> : null}
    </div>
  );
}
