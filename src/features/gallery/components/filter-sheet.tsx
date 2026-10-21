'use client';

import * as React from 'react';
import { Filter, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/shared/ui/sheet';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/shared/ui/drawer';
import { Button } from '@/shared/ui/button';
import { StarRating } from '@/features/gallery/components/star-rating';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { cn } from '@/shared/lib/utils';
import { SELECTION_COLORS } from '@/features/gallery/lib/selection-colors';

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
    onFiltersChange({
      ...filters,
      minRating: filters.minRating === rating ? null : rating,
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
    <div className="space-y-6 p-4">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Filter by rating</h3>
          {filters.minRating !== null && (
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, minRating: null })}
              className="cursor-pointer text-[10px] text-muted-foreground hover:underline"
            >
              Clear
            </button>
          )}
        </div>
        <StarRating
          rating={filters.minRating ?? 0}
          onRate={handleRatingClick}
          interactive
          size="md"
        />
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Filter by color</h3>
          {filters.color !== null && (
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, color: null })}
              className="cursor-pointer text-[10px] text-muted-foreground hover:underline"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {SELECTION_COLORS.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => handleColorClick(c.name)}
              className={cn(
                'size-8 cursor-pointer rounded-full transition-all hover:scale-110',
                c.class,
                filters.color === c.name
                  ? 'ring-2 ring-offset-2 ring-primary'
                  : 'opacity-60 hover:opacity-100',
              )}
              title={`Filter by ${c.name}`}
              aria-label={`Filter by ${c.name}`}
            />
          ))}
        </div>
      </div>

      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full text-xs text-muted-foreground hover:text-foreground"
          onClick={clearFilters}
        >
          <X className="mr-2 size-3" />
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
          <Button variant="outline" size="sm" className="h-9 gap-2 px-3">
            <Filter className={cn('size-4', hasFilters && 'fill-primary text-primary')} />
            <span>Filter</span>
            {hasFilters && (
              <span className="ml-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
                !
              </span>
            )}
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
          <Button variant="outline" size="sm" className="h-9 gap-2 px-3">
            <Filter className={cn('size-4', hasFilters && 'fill-primary text-primary')} />
            <span>Filter</span>
            {hasFilters && (
              <span className="ml-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
                !
              </span>
            )}
          </Button>
        }
      />
      <SheetContent side="left">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <FilterContent filters={filters} onFiltersChange={onFiltersChange} />
      </SheetContent>
    </Sheet>
  );
}
