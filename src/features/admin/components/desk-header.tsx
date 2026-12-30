'use client';

import type { RefObject } from 'react';
import { Database, Loader2 } from 'lucide-react';
import { m } from 'motion/react';
import type { GalleryMode } from '@/features/admin/components/gallery-card';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';

export type StorageUsage = {
  count: number;
  usedBytes: number;
  limit: number;
};

export type DeskView = 'galleries' | 'storage';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function storageUsagePercent(storageUsage: StorageUsage | undefined) {
  if (!storageUsage || storageUsage.limit <= 0) return 0;
  return (storageUsage.usedBytes / storageUsage.limit) * 100;
}

export function StorageUsageStrip({
  storageUsage,
}: {
  readonly storageUsage: StorageUsage | undefined;
}) {
  const usagePercent = storageUsagePercent(storageUsage);

  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="flex items-center gap-3">
        <Database className="size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <span className="font-medium">
              {formatBytes(storageUsage?.usedBytes ?? 0)} / {formatBytes(storageUsage?.limit ?? 0)}
              <span className="font-normal text-muted-foreground">
                {' · '}
                {storageUsage?.count ?? 0} photos
              </span>
            </span>
            <span className="text-muted-foreground">{usagePercent.toFixed(1)}% used</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <m.div
              className="h-full origin-left bg-primary"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: Math.min(usagePercent, 100) / 100 }}
              transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function DeskViewSwitch({
  view,
  usagePercent,
  onViewChange,
}: {
  readonly view: DeskView;
  readonly usagePercent: number;
  readonly onViewChange: (view: DeskView) => void;
}) {
  const showUsageChip = usagePercent >= 80;

  return (
    <div
      role="tablist"
      aria-label="Desk views"
      className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1"
    >
      <Button
        type="button"
        role="tab"
        aria-selected={view === 'galleries'}
        variant={view === 'galleries' ? 'default' : 'ghost'}
        className="w-full"
        onClick={() => onViewChange('galleries')}
      >
        Galleries
      </Button>
      <Button
        type="button"
        role="tab"
        aria-selected={view === 'storage'}
        variant={view === 'storage' ? 'default' : 'ghost'}
        className="w-full"
        onClick={() => onViewChange('storage')}
      >
        Storage
        {showUsageChip ? (
          <span className="ml-2 text-xs opacity-80">{usagePercent.toFixed(0)}%</span>
        ) : null}
      </Button>
    </div>
  );
}

export function CreateGalleryForm({
  inputRef,
  isCreating,
  mode,
  onModeChange,
  onCreate,
}: {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly isCreating: boolean;
  readonly mode: GalleryMode | null;
  readonly onModeChange: (mode: GalleryMode) => void;
  readonly onCreate: () => void;
}) {
  return (
    <div className="space-y-4">
      <Input placeholder="Gallery name..." ref={inputRef} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Mode</legend>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={mode === 'easy' ? 'default' : 'outline'}
            aria-pressed={mode === 'easy'}
            onClick={() => onModeChange('easy')}
          >
            Easy
          </Button>
          <Button
            type="button"
            variant={mode === 'pro' ? 'default' : 'outline'}
            aria-pressed={mode === 'pro'}
            onClick={() => onModeChange('pro')}
          >
            Pro
          </Button>
        </div>
        {mode === 'easy' ? (
          <p className="text-sm text-muted-foreground">
            One link. People can look and download. A username is enough to choose.
          </p>
        ) : null}
        {mode === 'pro' ? (
          <p className="text-sm text-muted-foreground">
            A look-only viewer link, and a reviewer link with a password.
          </p>
        ) : null}
      </fieldset>
      <Button
        className="w-full"
        type="button"
        disabled={isCreating || mode === null}
        onClick={onCreate}
      >
        {isCreating && <Loader2 className="size-4 animate-spin" />}
        Create
      </Button>
    </div>
  );
}
