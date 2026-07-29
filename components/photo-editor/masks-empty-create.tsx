'use client';

import type { MaskToolKind } from '@/hooks/use-photo-editor';
import type { AiMaskKind } from '@/lib/photo-editor/types';
import { AI_SELECTS, TOOLS } from './masks-panel-constants';

interface MasksEmptyCreateProps {
  readonly onSelectAi: (kind: AiMaskKind) => void;
  readonly onSelectTool: (tool: MaskToolKind) => void;
}

export function MasksEmptyCreate({ onSelectAi, onSelectTool }: MasksEmptyCreateProps) {
  return (
    <div className='space-y-4'>
      <div>
        <p className='text-xs font-semibold text-foreground'>Create new mask</p>
        <p className='mt-1 text-[11px] text-muted-foreground'>
          Start with an AI selection or draw one yourself.
        </p>
      </div>

      <div className='space-y-2'>
        <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Select</p>
        <div className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'>
          {AI_SELECTS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type='button'
                onClick={() => onSelectAi(item.id)}
                className='flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              >
                <Icon className='size-5' aria-hidden />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className='space-y-2'>
        <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Tools</p>
        <div className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'>
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type='button'
                onClick={() => onSelectTool(tool.id)}
                className='flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              >
                <Icon className='size-5' aria-hidden />
                {tool.label.replace(' range', '')}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
