'use client';

import { useRef, useState, useOptimistic, startTransition, type RefObject } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import { useClientSession } from '@/shared/components/providers/client-session';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { Loader2, Plus, Pencil, Trash2, Folder, Database, Check } from 'lucide-react';
import { Link } from 'next-view-transitions';
import { to } from '@/shared/lib/utils';
import { RemoteImage, useRemoteImageFailure } from '@/shared/components/remote-image';
import {
  createGalleryAction,
  updateGalleryNameAction,
  deleteGalleryAction,
} from '@/features/admin/actions/galleries';
import { getStorageUsageAction } from '@/features/admin/actions/photos';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';

type GalleryMode = 'easy' | 'pro';
type GalleryStatus = 'proof' | 'delivery';

type GalleryListItem = {
  id: string;
  name: string;
  slug: string;
  photoCount: number;
  previewUrl: string | null;
  previewBlurDataUrl?: string | null;
  mode?: GalleryMode;
  status?: GalleryStatus;
};

type StorageUsage = {
  count: number;
  usedBytes: number;
  limit: number;
};

type OptimisticAction =
  | { type: 'add'; gallery: GalleryListItem }
  | { type: 'delete'; id: string }
  | { type: 'update'; id: string; name: string };

function GalleryCover({
  gallery,
  onOpen,
  onPreviewFailed,
}: {
  readonly gallery: GalleryListItem;
  readonly onOpen: () => void;
  readonly onPreviewFailed?: (failed: boolean) => void;
}) {
  const { failed, onFailedChange } = useRemoteImageFailure(gallery.previewUrl ?? '');

  const handleFailed = (next: boolean) => {
    onFailedChange(next);
    onPreviewFailed?.(next);
  };

  return (
    <div className="relative aspect-video overflow-hidden bg-muted">
      {gallery.previewUrl ? (
        <RemoteImage
          src={gallery.previewUrl}
          blurDataUrl={gallery.previewBlurDataUrl ?? undefined}
          alt=""
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover transition-[scale] duration-300 ease-out-strong group-hover:scale-103"
          onFailedChange={handleFailed}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <Folder className="size-10" />
        </div>
      )}
      {failed ? null : (
        <Link
          href={`/gallery/${gallery.slug}`}
          prefetch={true}
          aria-label={gallery.name}
          onClick={onOpen}
          className="absolute inset-0 cursor-pointer"
        />
      )}
      <div className="pointer-events-none absolute right-2 bottom-2 z-30 rounded bg-black/60 px-2 py-1 text-[10px] text-white backdrop-blur">
        {gallery.photoCount} photos
      </div>
    </div>
  );
}

const galleryMotion = {
  initial: { opacity: 0, scale: 0.92 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.92 },
  transition: {
    opacity: { duration: 0.2 },
    scale: { type: 'spring' as const, bounce: 0.2, duration: 0.35 },
    layout: { type: 'spring' as const, bounce: 0.15, duration: 0.4 },
  },
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function StorageUsageCard({ storageUsage }: { readonly storageUsage: StorageUsage | undefined }) {
  const usagePercent = storageUsage ? (storageUsage.usedBytes / storageUsage.limit) * 100 : 0;

  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <CardTitle>Storage Usage</CardTitle>
        <CardDescription>Monitor your Cloudflare R2 storage limits.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-full">
            <Database className="size-6 text-primary" />
          </div>
          <div className="flex-1 space-y-2">
            <div className="flex justify-between text-sm font-medium">
              <span>
                {formatBytes(storageUsage?.usedBytes ?? 0)} /{' '}
                {formatBytes(storageUsage?.limit ?? 0)}
                {' · '}
                {storageUsage?.count ?? 0} photos
              </span>
              <span>{usagePercent.toFixed(2)}% used</span>
            </div>
            <div className="h-2.5 w-full bg-secondary rounded-full overflow-hidden">
              <m.div
                className="h-full origin-left bg-primary"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: Math.min(usagePercent, 100) / 100 }}
                transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CreateGalleryCard({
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
    <Card>
      <CardHeader>
        <CardTitle>New Gallery</CardTitle>
        <CardDescription>Choose Easy or Pro, then create the gallery.</CardDescription>
      </CardHeader>
      <CardContent>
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
            {isCreating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4 mr-2" />
            )}
            Create
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function galleryModeLabel(mode: GalleryMode | undefined) {
  if (mode === 'pro') return 'Pro';
  if (mode === 'easy') return 'Easy';
  return null;
}

function galleryStatusLabel(status: GalleryStatus | undefined) {
  if (status === 'delivery') return 'Delivery';
  if (status === 'proof') return 'Proof';
  return null;
}

function GalleryCardEditor({
  galleryName,
  editingName,
  onEditingNameChange,
  onSaveName,
}: {
  readonly galleryName: string;
  readonly editingName: string;
  readonly onEditingNameChange: (name: string) => void;
  readonly onSaveName: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input value={editingName} onChange={(e) => onEditingNameChange(e.target.value)} autoFocus />
      <Button size="icon-xs" aria-label={`Save ${galleryName}`} onClick={onSaveName}>
        <Check className="size-4" />
      </Button>
    </div>
  );
}

function GalleryCardTitle({
  gallery,
  previewFailed,
  onOpen,
}: {
  readonly gallery: GalleryListItem;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <CardTitle className="text-base truncate">
      {previewFailed ? (
        <Link href={`/gallery/${gallery.slug}`} prefetch={true} onClick={onOpen}>
          {gallery.name}
        </Link>
      ) : (
        gallery.name
      )}
    </CardTitle>
  );
}

function GalleryCardMeta({ gallery }: { readonly gallery: GalleryListItem }) {
  const modeLabel = galleryModeLabel(gallery.mode);
  const statusLabel = galleryStatusLabel(gallery.status);
  if (!modeLabel && !statusLabel) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {modeLabel}
      {modeLabel && statusLabel ? ' · ' : null}
      {statusLabel}
    </p>
  );
}

function GalleryCardActions({
  galleryName,
  onStartEdit,
  onAskDelete,
}: {
  readonly galleryName: string;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-1 transition-opacity">
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={`Rename ${galleryName}`}
        onClick={onStartEdit}
      >
        <Pencil className="size-4" />
      </Button>
      <Button
        size="icon-xs"
        variant="ghost"
        className="text-destructive hover:bg-destructive/10"
        aria-label={`Delete ${galleryName}`}
        onClick={onAskDelete}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

function GalleryCardSummary({
  gallery,
  previewFailed,
  onOpen,
  onStartEdit,
  onAskDelete,
}: {
  readonly gallery: GalleryListItem;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="min-w-0">
        <GalleryCardTitle gallery={gallery} previewFailed={previewFailed} onOpen={onOpen} />
        <GalleryCardMeta gallery={gallery} />
      </div>
      <GalleryCardActions
        galleryName={gallery.name}
        onStartEdit={onStartEdit}
        onAskDelete={onAskDelete}
      />
    </div>
  );
}

function GalleryCard({
  gallery,
  isEditing,
  editingName,
  previewFailed,
  onOpen,
  onPreviewFailed,
  onEditingNameChange,
  onSaveName,
  onStartEdit,
  onAskDelete,
}: {
  readonly gallery: GalleryListItem;
  readonly isEditing: boolean;
  readonly editingName: string;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
  readonly onPreviewFailed: (failed: boolean) => void;
  readonly onEditingNameChange: (name: string) => void;
  readonly onSaveName: () => void;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <Card className="overflow-hidden group hover:border-primary transition-colors">
      <GalleryCover gallery={gallery} onOpen={onOpen} onPreviewFailed={onPreviewFailed} />
      <CardHeader className="p-4 space-y-0">
        {isEditing ? (
          <GalleryCardEditor
            galleryName={gallery.name}
            editingName={editingName}
            onEditingNameChange={onEditingNameChange}
            onSaveName={onSaveName}
          />
        ) : (
          <GalleryCardSummary
            gallery={gallery}
            previewFailed={previewFailed}
            onOpen={onOpen}
            onStartEdit={onStartEdit}
            onAskDelete={onAskDelete}
          />
        )}
      </CardHeader>
    </Card>
  );
}

export function GalleriesList({
  initialGalleries,
  initialStorageUsage,
}: {
  initialGalleries?: GalleryListItem[];
  initialStorageUsage?: StorageUsage;
}) {
  const { isAdmin, setPendingGallery } = useClientSession();
  const [galleries, setGalleries] = useState<GalleryListItem[] | undefined>(initialGalleries);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | undefined>(initialStorageUsage);

  const [optimisticGalleries, addOptimisticGallery] = useOptimistic(
    galleries || [],
    (state, action: OptimisticAction) => {
      switch (action.type) {
        case 'add':
          return [action.gallery, ...state];
        case 'delete':
          return state.filter((g) => g.id !== action.id);
        case 'update':
          return state.map((g) => (g.id === action.id ? { ...g, name: action.name } : g));
        default:
          return state;
      }
    },
  );

  async function refreshStorage() {
    const sData = await getStorageUsageAction();
    setStorageUsage(sData);
  }

  const inputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createMode, setCreateMode] = useState<GalleryMode | null>(null);
  const [deleteGalleryId, setDeleteGalleryId] = useState<string | null>(null);
  const [failedPreviewIds, setFailedPreviewIds] = useState<ReadonlySet<string>>(new Set());

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-muted-foreground text-lg">You are not authorized to view this page.</p>
        <Link href="/" className="mt-4 cursor-pointer text-primary hover:underline">
          Go home
        </Link>
      </div>
    );
  }

  const handleCreate = () => {
    const newGalleryName = inputRef.current?.value;
    if (!newGalleryName?.trim() || !createMode) return;
    const mode = createMode;
    setIsCreating(true);

    startTransition(async () => {
      const { data, error } = await to(createGalleryAction(newGalleryName, mode));
      if (!error && data) {
        inputRef.current!.value = '';
        setCreateMode(null);
        setGalleries((prev) => [
          {
            id: data.id,
            name: data.name,
            slug: data.slug,
            photoCount: 0,
            previewUrl: null,
            mode: data.mode,
            status: data.status,
          },
          ...(prev ?? []),
        ]);
      }
      setIsCreating(false);
    });
  };

  const handleUpdateName = (id: string) => {
    if (!editingName.trim()) return;
    const name = editingName;
    startTransition(async () => {
      addOptimisticGallery({ type: 'update', id, name });
      const { error } = await to(updateGalleryNameAction(id, name));
      if (!error) {
        setEditingId(null);
        setGalleries((prev) => prev?.map((g) => (g.id === id ? { ...g, name } : g)));
      }
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      addOptimisticGallery({ type: 'delete', id });
      const { error } = await to(deleteGalleryAction(id));
      if (!error) {
        setGalleries((prev) => prev?.filter((g) => g.id !== id));
        void refreshStorage();
      }
    });
  };

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="flex-1 bg-zinc-50 dark:bg-black p-8">
          <div className="container mx-auto max-w-5xl space-y-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-3xl font-bold tracking-tight">Gallery Management</h1>
              <p className="text-muted-foreground">
                Create and manage your client photo galleries.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <StorageUsageCard storageUsage={storageUsage} />
              <CreateGalleryCard
                inputRef={inputRef}
                isCreating={isCreating}
                mode={createMode}
                onModeChange={setCreateMode}
                onCreate={handleCreate}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {galleries === undefined &&
                [1, 2, 3].map((id) => (
                  <Card key={`skeleton-${id}`}>
                    <div className="aspect-video skeleton" />
                    <CardContent className="p-4 space-y-2">
                      <div className="h-4 w-3/4 rounded skeleton" />
                      <div className="h-3 w-1/2 rounded skeleton" />
                    </CardContent>
                  </Card>
                ))}
              <AnimatePresence mode="popLayout" initial={false}>
                {galleries !== undefined &&
                  optimisticGalleries.map((gallery) => (
                    <m.div
                      key={gallery.id}
                      layout
                      initial={galleryMotion.initial}
                      animate={galleryMotion.animate}
                      exit={galleryMotion.exit}
                      transition={galleryMotion.transition}
                    >
                      <GalleryCard
                        gallery={gallery}
                        isEditing={editingId === gallery.id}
                        editingName={editingName}
                        previewFailed={failedPreviewIds.has(gallery.id)}
                        onOpen={() => {
                          setPendingGallery({
                            id: gallery.id,
                            name: gallery.name,
                            slug: gallery.slug,
                          });
                        }}
                        onPreviewFailed={(failed) => {
                          setFailedPreviewIds((current) => {
                            const next = new Set(current);
                            if (failed) next.add(gallery.id);
                            else next.delete(gallery.id);
                            return next;
                          });
                        }}
                        onEditingNameChange={setEditingName}
                        onSaveName={() => handleUpdateName(gallery.id)}
                        onStartEdit={() => {
                          setEditingId(gallery.id);
                          setEditingName(gallery.name);
                        }}
                        onAskDelete={() => setDeleteGalleryId(gallery.id)}
                      />
                    </m.div>
                  ))}
              </AnimatePresence>
              {galleries !== undefined && optimisticGalleries.length === 0 && (
                <div className="col-span-full py-20 text-center border-2 border-dashed rounded-xl">
                  <Folder className="size-12 mx-auto text-muted-foreground/30 mb-4" />
                  <p className="text-muted-foreground">No galleries created yet.</p>
                </div>
              )}
            </div>
          </div>

          <ConfirmDialog
            open={deleteGalleryId !== null}
            onOpenChange={(open) => {
              if (!open) setDeleteGalleryId(null);
            }}
            title="Delete gallery?"
            description="This will permanently delete this gallery and all its photos. This cannot be undone."
            onConfirm={() => {
              if (!deleteGalleryId) return;
              const id = deleteGalleryId;
              setDeleteGalleryId(null);
              handleDelete(id);
            }}
          />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
