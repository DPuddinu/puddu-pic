'use client';

import * as React from 'react';
import { Filter, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { StarRating } from '@/components/star-rating';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

const SELECTION_COLORS = [
  { name: 'red', class: 'bg-red-500' },
  { name: 'orange', class: 'bg-orange-500' },
  { name: 'yellow', class: 'bg-yellow-400' },
  { name: 'green', class: 'bg-emerald-500' },
  { name: 'blue', class: 'bg-blue-500' },
];

export interface FilterState {
  minRating: number | null;
  color: string | null;
}

interface FilterContentProps {
  readonly filters: FilterState;
  readonly onFiltersChange: (filters: FilterState) => void;
}

function FilterContent({ filters, onFiltersChange }: FilterContentProps) {
  const handleRatingClick = (rating: number) => {
    // Following user's specific request: tapping the 3rd star means "at least 4 stars"
    // We'll treat this as: value = tapped_star + 1 (capped at 5)
    const value = Math.min(rating + 1, 5);
    onFiltersChange({
      ...filters,
      minRating: filters.minRating === value ? null : value,
    });
  };

  const handleColorClick = (color: string) => {
    onFiltersChange({
      ...filters,
      color: filters.color === color ? null : color,
    });
  };

  const clearFilters = () => {
    onFiltersChange({ minRating: null, color: null });
  };

  const hasFilters = filters.minRating !== null || filters.color !== null;

  return (
    <div className='space-y-6 p-4'>
      <div className='space-y-4'>
        <div className='flex items-center justify-between'>
          <h3 className='text-sm font-medium'>Filter by rating</h3>
          {filters.minRating !== null && (
            <button onClick={() => onFiltersChange({ ...filters, minRating: null })} className='text-[10px] text-muted-foreground hover:underline'>
              Clear
            </button>
          )}
        </div>
        <div className='space-y-2'>
          {/* We show the stars, but we adjust the display to reflect that tapping a star sets a higher rating */}
          <StarRating 
            rating={filters.minRating ? filters.minRating - 1 : 0} 
            onRate={handleRatingClick} 
            interactive 
            size='md' 
          />
          <p className='text-[10px] text-muted-foreground'>
            {filters.minRating 
              ? `Filtering: Showing photos with at least ${filters.minRating} stars` 
              : 'Tap a star to filter. Example: 3rd star shows photos with at least 4 stars'}
          </p>
        </div>
      </div>

      <div className='space-y-4'>
        <div className='flex items-center justify-between'>
          <h3 className='text-sm font-medium'>Filter by color</h3>
          {filters.color !== null && (
            <button onClick={() => onFiltersChange({ ...filters, color: null })} className='text-[10px] text-muted-foreground hover:underline'>
              Clear
            </button>
          )}
        </div>
        <div className='flex flex-wrap gap-2'>
          {SELECTION_COLORS.map((c) => (
            <button
              key={c.name}
              type='button'
              onClick={() => handleColorClick(c.name)}
              className={cn(
                'size-8 rounded-full transition-all hover:scale-110',
                c.class,
                filters.color === c.name ? 'ring-2 ring-offset-2 ring-primary' : 'opacity-60 hover:opacity-100'
              )}
              title={`Filter by ${c.name}`}
            />
          ))}
        </div>
      </div>

      {hasFilters && (
        <Button variant='ghost' size='sm' className='w-full text-xs text-muted-foreground hover:text-foreground' onClick={clearFilters}>
          <X className='mr-2 size-3' />
          Clear all filters
        </Button>
      )}
    </div>
  );
}

interface FilterSheetProps {
  readonly filters: FilterState;
  readonly onFiltersChange: (filters: FilterState) => void;
}

export function FilterSheet({ filters, onFiltersChange }: FilterSheetProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);

  const hasFilters = filters.minRating !== null || filters.color !== null;

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>
          <Button variant='outline' size='sm' className='h-9 gap-2 px-3'>
            <Filter className={cn('size-4', hasFilters && 'fill-primary text-primary')} />
            <span>Filters</span>
            {hasFilters && <span className='ml-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground'>!</span>}
          </Button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Filters</DrawerTitle>
          </DrawerHeader>
          <FilterContent filters={filters} onFiltersChange={onFiltersChange} />
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant='outline' size='sm' className='h-9 gap-2 px-3'>
            <Filter className={cn('size-4', hasFilters && 'fill-primary text-primary')} />
            <span>Filters</span>
            {hasFilters && <span className='ml-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground'>!</span>}
          </Button>
        }
      />
      <SheetContent side='left'>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <FilterContent filters={filters} onFiltersChange={onFiltersChange} />
      </SheetContent>
    </Sheet>
  );
}
