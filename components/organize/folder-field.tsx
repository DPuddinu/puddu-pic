'use client';

import { FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

type FolderFieldProps = {
  label: string;
  folderName: string | null;
  onPick: () => void;
  disabled?: boolean;
};

export function FolderField({
  label,
  folderName,
  onPick,
  disabled,
}: Readonly<FolderFieldProps>) {
  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      <span className='text-xs font-medium text-muted-foreground'>{label}</span>
      <div className='flex min-w-0 items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={onPick}
          disabled={disabled}
          className='shrink-0 gap-1.5'
        >
          <FolderOpen className='size-3.5' />
          Choose
        </Button>
        <span className='min-w-0 truncate text-sm' title={folderName ?? undefined}>
          {folderName ?? 'No folder selected'}
        </span>
      </div>
    </div>
  );
}
