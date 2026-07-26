'use client';

import { useRef, useState, useOptimistic } from 'react';
import { usePhotoStore } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Plus, Pencil, Trash2, Folder, Database, Check } from 'lucide-react';
import { Link } from 'next-view-transitions';
import Image from 'next/image';
import { to } from '@/lib/utils';
import { listGalleriesAction, createGalleryAction, updateGalleryNameAction, deleteGalleryAction } from '@/actions/galleries';
import { getStorageUsageAction } from '@/actions/photos';

type GalleryListItem = {
  id: string;
  name: string;
  slug: string;
  photoCount: number;
  previewUrl: string | null;
};

type StorageUsage = {
  count: number;
  usedBytes: number;
  limit: number;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function GalleriesList({ 
  initialGalleries, 
  initialStorageUsage 
}: { 
  initialGalleries?: GalleryListItem[];
  initialStorageUsage?: StorageUsage;
}) {
  const { isAdmin, setPendingGallery } = usePhotoStore();
  const [galleries, setGalleries] = useState<GalleryListItem[] | undefined>(initialGalleries);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | undefined>(initialStorageUsage);
  
  const [optimisticGalleries, addOptimisticGallery] = useOptimistic(
    galleries || [],
    (state, action: { type: 'add' | 'delete' | 'update'; gallery?: GalleryListItem; id?: string; name?: string }) => {
      switch (action.type) {
        case 'add':
          return action.gallery ? [action.gallery, ...state] : state;
        case 'delete':
          return state.filter(g => g.id !== action.id);
        case 'update':
          return state.map(g => g.id === action.id ? { ...g, name: action.name ?? g.name } : g);
        default:
          return state;
      }
    }
  );

  async function fetchData() {
    const [gData, sData] = await Promise.all([
      listGalleriesAction(),
      getStorageUsageAction()
    ]);
    setGalleries(gData);
    setStorageUsage(sData);
  }

  const inputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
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

    const tempId = Math.random().toString();
    addOptimisticGallery({ 
      type: 'add', 
      gallery: { 
        id: tempId, 
        name: newGalleryName, 
        slug: '#', 
        photoCount: 0, 
        previewUrl: null 
      } 
    });

    const { error } = await to(createGalleryAction(newGalleryName));
    if (!error) {
      inputRef.current!.value = '';
      fetchData();
    }
    setIsCreating(false);
  };

  const handleUpdateName = async (id: string) => {
    if (!editingName.trim()) return;
    addOptimisticGallery({ type: 'update', id, name: editingName });
    const { error } = await to(updateGalleryNameAction(id, editingName));
    if (!error) {
      setEditingId(null);
      fetchData();
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this gallery and all its photos?')) {
      addOptimisticGallery({ type: 'delete', id });
      const { error } = await to(deleteGalleryAction(id));
      if (!error) {
        fetchData();
      }
    }
  };

  const usagePercent = storageUsage ? (storageUsage.usedBytes / storageUsage.limit) * 100 : 0;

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
  } else if (optimisticGalleries.length === 0) {
    galleriesContent = (
      <div className='col-span-full py-20 text-center border-2 border-dashed rounded-xl'>
        <Folder className='size-12 mx-auto text-muted-foreground/30 mb-4' />
        <p className='text-muted-foreground'>No galleries created yet.</p>
      </div>
    );
  } else {
    galleriesContent = optimisticGalleries.map((gallery) => (
      <Card key={gallery.id} className='overflow-hidden group hover:border-primary transition-colors'>
        <Link
          href={`/gallery/${gallery.slug}`}
          prefetch={true}
          onClick={() => {
            setPendingGallery({ id: gallery.id, name: gallery.name, slug: gallery.slug });
          }}
        >
          <div className='relative aspect-video bg-muted overflow-hidden'>
            {gallery.previewUrl ? (
              <Image
                src={gallery.previewUrl}
                alt={gallery.name}
                fill
                sizes='(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
                className='object-cover group-hover:scale-105 transition-transform'
              />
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
          {editingId === gallery.id ? (
            <div className='flex items-center gap-2'>
              <Input
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                autoFocus
              />
              <Button size='icon-xs' onClick={() => handleUpdateName(gallery.id)}>
                <Check className='size-4' />
              </Button>
            </div>
          ) : (
            <div className='flex items-center justify-between'>
              <CardTitle
                className='text-base truncate'
              >
                {gallery.name}
              </CardTitle>
              <div className='flex items-center gap-1  transition-opacity'>
                <Button size='icon-xs' variant='ghost' onClick={() => { setEditingId(gallery.id); setEditingName(gallery.name); }}>
                  <Pencil className='size-4' />
                </Button>
                <Button size='icon-xs' variant='ghost' className='text-destructive hover:bg-destructive/10' onClick={() => handleDelete(gallery.id)}>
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
                    <span>
                      {formatBytes(storageUsage?.usedBytes ?? 0)} / {formatBytes(storageUsage?.limit ?? 0)}
                      {' · '}
                      {storageUsage?.count ?? 0} photos
                    </span>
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
