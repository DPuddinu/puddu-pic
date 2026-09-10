'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/photo-editor/segmented-control';
import { GalleriesList } from '@/components/galleries-list';
import { OrganizePanel } from '@/components/organize/organize-panel';

const HOME_TABS = [
  { value: 'galleries', label: 'Galleries' },
  { value: 'organize', label: 'Organize' },
] as const;

type HomeTab = (typeof HOME_TABS)[number]['value'];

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

export function HomeDashboard({
  initialGalleries,
  initialStorageUsage,
}: Readonly<{
  initialGalleries?: GalleryListItem[];
  initialStorageUsage?: StorageUsage;
}>) {
  const [tab, setTab] = useState<HomeTab>('galleries');

  return (
    <div className='container mx-auto flex flex-col gap-5 py-8 px-4'>
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <h1 className='text-2xl font-bold tracking-tight'>PudduPics</h1>
          <p className='text-sm text-muted-foreground'>Manage galleries and prepare local photo files.</p>
        </div>
        <SegmentedControl
          options={HOME_TABS}
          value={tab}
          onChange={setTab}
          className='w-full sm:w-auto sm:min-w-56'
          buttonClassName='text-xs'
        />
      </div>

      {tab === 'galleries' ? (
        <GalleriesList
          initialGalleries={initialGalleries}
          initialStorageUsage={initialStorageUsage}
          embedded
        />
      ) : (
        <OrganizePanel />
      )}
    </div>
  );
}
