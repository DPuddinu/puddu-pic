'use client';

import { CompressTool } from '@/components/organize/compress-tool';
import { MoveRawTool } from '@/components/organize/move-raw-tool';
import { SelectRawTool } from '@/components/organize/select-raw-tool';
import { SyncRawTool } from '@/components/organize/sync-raw-tool';
import { cn } from '@/lib/utils';
import { useState } from 'react';

const TOOL_TABS = [
  { value: 'move', label: 'Move RAW', hint: 'Into RAW/' },
  { value: 'sync', label: 'Sync RAW', hint: 'Cull rejects' },
  { value: 'select', label: 'Select RAW', hint: 'By selection string' },
  { value: 'compress', label: 'Compress', hint: 'Smaller JPGs' },
] as const;

type OrganizeTool = (typeof TOOL_TABS)[number]['value'];

export function OrganizePanel() {
  const [tool, setTool] = useState<OrganizeTool>('move');

  return (
    <div className='mx-auto w-full max-w-5xl'>
      <div className='mb-4'>
        <h2 className='text-lg font-semibold tracking-tight'>Organize photos</h2>
        <p className='text-sm text-muted-foreground'>
          Local RAW tools — move, cull, select, and compress before upload.
        </p>
      </div>

      <div className='flex flex-col gap-4 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6'>
        <nav className='flex gap-1 overflow-x-auto md:flex-col md:overflow-visible' aria-label='Organize tools'>
          {TOOL_TABS.map((tab) => (
            <button
              key={tab.value}
              type='button'
              aria-pressed={tool === tab.value}
              onClick={() => setTool(tab.value)}
              className={cn(
                'shrink-0 rounded-md px-3 py-2 text-left transition-colors md:w-full',
                tool === tab.value
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              )}
            >
              <span className='block text-sm font-medium'>{tab.label}</span>
              <span className='hidden text-xs text-muted-foreground md:block'>{tab.hint}</span>
            </button>
          ))}
        </nav>

        <div className='min-w-0 rounded-lg border bg-card p-4 sm:p-5'>
          {tool === 'move' && <MoveRawTool />}
          {tool === 'sync' && <SyncRawTool />}
          {tool === 'select' && <SelectRawTool />}
          {tool === 'compress' && <CompressTool />}
        </div>
      </div>
    </div>
  );
}
