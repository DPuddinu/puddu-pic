'use client';

import { startTransition, useOptimistic, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EditorCategory {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly badge?: string | null;
  readonly content: ReactNode;
}

interface EditorCategoryDrawerProps {
  readonly categories: readonly EditorCategory[];
  readonly className?: string;
}

export function EditorCategoryDrawer({ categories, className }: EditorCategoryDrawerProps) {
  const [openId, setOpenId] = useState<string | null>(() => categories[0]?.id ?? null);
  const [optimisticOpenId, setOptimisticOpenId] = useOptimistic(openId);

  return (
    <div className={cn('divide-y divide-border rounded-lg border border-border', className)}>
      {categories.map((category) => {
        const open = optimisticOpenId === category.id;
        return (
          <section key={category.id} className='overflow-hidden'>
            <h3 className='m-0'>
              <button
                type='button'
                aria-expanded={open}
                onClick={() => {
                  startTransition(() => {
                    const next = optimisticOpenId === category.id ? null : category.id;
                    setOptimisticOpenId(next);
                    setOpenId(next);
                  });
                }}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition-colors duration-200',
                  'hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  open ? 'bg-muted/40 text-foreground' : 'text-foreground/90'
                )}
              >
                <span className='min-w-0 flex-1'>
                  <span className='block text-sm font-medium'>{category.label}</span>
                  {category.description ? (
                    <span className='mt-0.5 block text-[11px] text-muted-foreground'>{category.description}</span>
                  ) : null}
                </span>
                {category.badge ? (
                  <span className='shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary'>
                    {category.badge}
                  </span>
                ) : null}
                <ChevronDown
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
                    open && 'rotate-180'
                  )}
                  aria-hidden
                />
              </button>
            </h3>
            <div
              className={cn(
                'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
                open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
              )}
            >
              <div className='min-h-0 overflow-hidden'>
                <div className='px-3 pb-3 pt-1' inert={!open || undefined}>
                  {category.content}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
