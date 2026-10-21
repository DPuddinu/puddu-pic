'use client';

import * as React from 'react';
import { ArrowUpDown, Check } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/lib/utils';

export type SortOrder = 'rating-high' | 'rating-low' | 'newest';

interface SortPopoverProps {
  readonly value: SortOrder;
  readonly onChange: (value: SortOrder) => void;
}

const SORT_OPTIONS = [
  { label: 'Newest', value: 'newest' as const },
  { label: 'Rating: High to Low', value: 'rating-high' as const },
  { label: 'Rating: Low to High', value: 'rating-low' as const },
];

export function SortPopover({ value, onChange }: SortPopoverProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="h-9 gap-2 px-3">
            <ArrowUpDown className="size-4" />
            <span>Sort</span>
          </Button>
        }
      />
      <PopoverContent align="end" className="w-48 p-1">
        <div className="flex flex-col">
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={cn(
                'flex cursor-pointer items-center justify-between rounded-sm px-2 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                value === option.value ? 'bg-accent/50 font-medium' : 'text-muted-foreground',
              )}
            >
              {option.label}
              {value === option.value && <Check className="size-4" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
