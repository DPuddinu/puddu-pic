'use client';

import { useRef, useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { usePhotoStore } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Plus, Pencil, Trash2, Folder, Database, Check } from 'lucide-react';
import { Link } from 'next-view-transitions';
import { Id } from '@/convex/_generated/dataModel';
import { to } from '@/lib/utils';

export function GalleriesList({ initialGalleries }: { initialGalleries?: any[] }) {
  const { isAdmin } = usePhotoStore();
  const galleriesQuery = useQuery(api.galleries.list);
  const galleries = galleriesQuery ?? initialGalleries;
  const storageUsage = useQuery(api.photos.getStorageUsage);
  const createGallery = useMutation(api.galleries.create).withOptimisticUpdate((localStore, args) => {
    const existing = localStore.getQuery(api.galleries.list);
    if (existing) {
      localStore.setQuery(api.galleries.list, {}, [
        {
          _id: 'optimistic' as Id<'galleries'>,
          _creationTime: Date.now(),
          createdAt: Date.now(),
          name: args.name,
          slug: args.name.toLowerCase().replaceAll(/\s+/g, '-'),
          photoCount: 0,
          previewUrl: null,
        },
        ...existing,
      ]);
    }
  });
  const deleteGallery = useMutation(api.galleries.remove).withOptimisticUpdate((localStore, args) => {
    const existing = localStore.getQuery(api.galleries.list);
    if (existing) {
      localStore.setQuery(
        api.galleries.list,
        {},
        existing.filter((g) => g._id !== args.id)
      );
    }
  });
  const updateGalleryName = useMutation(api.galleries.updateName).withOptimisticUpdate((localStore, args) => {
    const existing = localStore.getQuery(api.galleries.list);
    if (existing) {
      localStore.setQuery(
        api.galleries.list,
        {},
        existing.map((g) => (g._id === args.id ? { ...g, name: args.name } : g))
      );
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<Id<'galleries'> | null>(null);
  const [editingName, setEditingName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  if (!isAdmin) {
    return (
      <div className='flex flex-col items-center justify-center py-20 text-center'>
        <p className='text-muted-foreground text-lg'>You are not authorized to view this page.</p>
        <Link href='/' className='mt-4 text-primary hover:underline'>Go home</Link>
      </div>
    );
  }

  const handleCreate = async () => {
    const newGalleryName = inputRef.current?.value;
    if (!newGalleryName?.trim()) return;
    setIsCreating(true);
    const { error } = await to(createGallery({ name: newGalleryName }));
    if (!error) {
      inputRef.current!.value = '';
    }
    setIsCreating(false);
  };

  const handleUpdateName = async (id: Id<'galleries'>) => {
    if (!editingName.trim()) return;
    const { error } = await to(updateGalleryName({ id, name: editingName }));
    if (!error) {
      setEditingId(null);
    }
  };

  const handleDelete = async (id: Id<'galleries'>) => {
    if (confirm('Are you sure you want to delete this gallery and all its photos?')) {
      await to(deleteGallery({ id }));
    }
  };

  const usagePercent = storageUsage ? (storageUsage.count * 1024 * 1024 / storageUsage.limit) * 100 : 0;

  let galleriesContent;
  if (galleries === undefined) {
    galleriesContent = [1, 2, 3].map((id) => (
      <Card key={`skeleton-${id}`} className='animate-pulse'>
        <div className='aspect-video bg-muted' />
        <CardContent className='p-4 space-y-2'>
          <div className='h-4 bg-muted rounded w-3/4' />
          <div className='h-3 bg-muted rounded w-1/2' />
        </CardContent>
      </Card>
    ));
  } else if (galleries.length === 0) {
    galleriesContent = (
      <div className='col-span-full py-20 text-center border-2 border-dashed rounded-xl'>
        <Folder className='size-12 mx-auto text-muted-foreground/30 mb-4' />
        <p className='text-muted-foreground'>No galleries created yet.</p>
      </div>
    );
  } else {
    galleriesContent = galleries.map((gallery) => (
      <Card key={gallery._id} className='overflow-hidden group hover:border-primary transition-colors'>
        <Link href={`/gallery/${gallery.slug}`} prefetch={true}>
          <div className='relative aspect-video bg-muted overflow-hidden'>
            {gallery.previewUrl ? (
              <img src={gallery.previewUrl} alt={gallery.name} className='object-cover size-full group-hover:scale-105 transition-transform' />
            ) : (
              <div className='flex items-center justify-center size-full text-muted-foreground'>
                <Folder className='size-10' />
              </div>
            )}
            <div className='absolute bottom-2 right-2 px-2 py-1 rounded bg-black/60 text-[10px] text-white backdrop-blur'>
              {gallery.photoCount} photos
            </div>
          </div>
        </Link>
        <CardHeader className='p-4 space-y-0'>
          {editingId === gallery._id ? (
            <div className='flex items-center gap-2'>
              <Input
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                autoFocus
              />
              <Button size='icon-xs' onClick={() => handleUpdateName(gallery._id)}>
                <Check className='size-4' />
              </Button>
            </div>
          ) : (
            <div className='flex items-center justify-between'>
              <CardTitle
                className='text-base truncate'
                style={{ viewTransitionName: `gallery-name-${gallery.slug}` }}
              >
                {gallery.name}
              </CardTitle>
              <div className='flex items-center gap-1  transition-opacity'>
                <Button size='icon-xs' variant='ghost' onClick={() => { setEditingId(gallery._id); setEditingName(gallery.name); }}>
                  <Pencil className='size-4' />
                </Button>
                <Button size='icon-xs' variant='ghost' className='text-destructive hover:bg-destructive/10' onClick={() => handleDelete(gallery._id)}>
                  <Trash2 className='size-4' />
                </Button>
              </div>
            </div>
          )}
        </CardHeader>
      </Card>
    ));
  }

  return (
    <div className='flex-1 bg-zinc-50 dark:bg-black p-8'>
      <div className='container mx-auto max-w-5xl space-y-8'>
        <div className='flex flex-col gap-2'>
          <h1 className='text-3xl font-bold tracking-tight'>Gallery Management</h1>
          <p className='text-muted-foreground'>Create and manage your client photo galleries.</p>
        </div>

        <div className='grid grid-cols-1 md:grid-cols-3 gap-6'>
          <Card className='md:col-span-2'>
            <CardHeader>
              <CardTitle>Storage Usage</CardTitle>
              <CardDescription>Monitor your Cloudflare R2 storage limits.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className='flex items-center gap-4'>
                <div className='p-3 bg-primary/10 rounded-full'>
                  <Database className='size-6 text-primary' />
                </div>
                <div className='flex-1 space-y-2'>
                  <div className='flex justify-between text-sm font-medium'>
                    <span>Photos stored: {storageUsage?.count ?? 0}</span>
                    <span>{usagePercent.toFixed(2)}% used</span>
                  </div>
                  <div className='h-2.5 w-full bg-secondary rounded-full overflow-hidden'>
                    <div className='h-full bg-primary' style={{ width: `${usagePercent}%` }} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>New Gallery</CardTitle>
              <CardDescription>Create a new empty gallery.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className='space-y-4'>
                <Input
                  placeholder='Gallery name...'
                  ref={inputRef}
                />
                <Button className='w-full' disabled={isCreating} onClick={handleCreate}>
                  {isCreating ? <Loader2 className='size-4 animate-spin' /> : <Plus className='size-4 mr-2' />}
                  Create
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'>
          {galleriesContent}
        </div>
      </div>
    </div>
  );
}
