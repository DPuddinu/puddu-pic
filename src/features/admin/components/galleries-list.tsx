'use client';

import { startTransition, useOptimistic, useRef, useState } from 'react';
import { Folder } from 'lucide-react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import { Link } from 'next-view-transitions';
import {
  createGalleryAction,
  deleteGalleryAction,
  updateGalleryNameAction,
} from '@/features/admin/actions/galleries';
import { getStorageUsageAction } from '@/features/admin/actions/photos';
import { BucketsCard, type AdminBucket } from '@/features/admin/components/buckets-card';
import {
  CreateGalleryForm,
  DeskViewSwitch,
  StorageUsageStrip,
  storageUsagePercent,
  type DeskView,
  type StorageUsage,
} from '@/features/admin/components/desk-header';
import {
  GalleryCard,
  type GalleryListItem,
  type GalleryMode,
} from '@/features/admin/components/gallery-card';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { useClientSession } from '@/shared/components/providers/client-session';
import { to } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';

type OptimisticAction =
  | { type: 'add'; gallery: GalleryListItem }
  | { type: 'delete'; id: string }
  | { type: 'update'; id: string; name: string };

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

export function GalleriesList({
  initialGalleries,
  initialStorageUsage,
  initialBuckets,
}: {
  initialGalleries?: GalleryListItem[];
  initialStorageUsage?: StorageUsage;
  initialBuckets?: AdminBucket[];
}) {
  const { isAdmin, setPendingGallery } = useClientSession();
  const [galleries, setGalleries] = useState<GalleryListItem[] | undefined>(initialGalleries);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | undefined>(initialStorageUsage);
  const [buckets, setBuckets] = useState<AdminBucket[]>(initialBuckets ?? []);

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
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteGalleryId, setDeleteGalleryId] = useState<string | null>(null);
  const [failedPreviewIds, setFailedPreviewIds] = useState<ReadonlySet<string>>(new Set());
  const [deskView, setDeskView] = useState<DeskView>('galleries');
  const usagePercent = storageUsagePercent(storageUsage);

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

  const handleCreateOpenChange = (open: boolean) => {
    if (isCreating) return;
    setCreateOpen(open);
    if (!open) {
      setCreateMode(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleCreate = () => {
    const newGalleryName = inputRef.current?.value;
    if (!newGalleryName?.trim() || !createMode) return;
    const mode = createMode;
    setIsCreating(true);

    startTransition(async () => {
      const { data, error } = await to(createGalleryAction(newGalleryName, mode));
      if (!error && data) {
        if (inputRef.current) inputRef.current.value = '';
        setCreateMode(null);
        setCreateOpen(false);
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
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <h1 className="text-3xl font-bold tracking-tight">Desk</h1>
                <p className="text-muted-foreground">
                  {deskView === 'galleries'
                    ? 'Create and manage your photo galleries.'
                    : 'Monitor storage and manage R2 buckets.'}
                </p>
              </div>
              <DeskViewSwitch
                view={deskView}
                usagePercent={usagePercent}
                onViewChange={setDeskView}
              />
            </div>

            {deskView === 'galleries' ? (
              <div className="space-y-8">
                <div className="flex justify-end">
                  <Button type="button" onClick={() => setCreateOpen(true)}>
                    New gallery
                  </Button>
                </div>

                <Dialog open={createOpen} onOpenChange={handleCreateOpenChange}>
                  <DialogContent className="max-w-md">
                    <div className="space-y-2">
                      <DialogHeader>
                        <DialogTitle>New Gallery</DialogTitle>
                        <DialogDescription>
                          Choose Easy or Pro, then create the gallery.
                        </DialogDescription>
                      </DialogHeader>
                      <CreateGalleryForm
                        inputRef={inputRef}
                        isCreating={isCreating}
                        mode={createMode}
                        onModeChange={setCreateMode}
                        onCreate={handleCreate}
                      />
                    </div>
                  </DialogContent>
                </Dialog>

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {galleries === undefined &&
                    [1, 2, 3].map((id) => (
                      <Card key={`skeleton-${id}`}>
                        <div className="aspect-video skeleton" />
                        <CardContent className="space-y-2 p-4">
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
                    <div className="col-span-full rounded-xl border-2 border-dashed py-20 text-center">
                      <Folder className="mx-auto mb-4 size-12 text-muted-foreground/30" />
                      <p className="text-muted-foreground">No galleries created yet.</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <StorageUsageStrip storageUsage={storageUsage} />
                <BucketsCard
                  buckets={buckets}
                  onBucketsChange={(next) => {
                    setBuckets(next);
                    void refreshStorage();
                  }}
                />
              </div>
            )}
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
