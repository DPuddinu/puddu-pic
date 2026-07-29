'use client';

import { startTransition, useOptimistic, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly className?: string;
  readonly buttonClassName?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  buttonClassName,
}: SegmentedControlProps<T>) {
  const [optimisticValue, setOptimisticValue] = useOptimistic(value);

  return (
    <div className={cn('flex gap-1 rounded-md bg-muted p-1', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          aria-pressed={optimisticValue === option.value}
          onClick={() => {
            startTransition(() => {
              setOptimisticValue(option.value);
              onChange(option.value);
            });
          }}
          className={cn(
            'flex-1 cursor-pointer rounded-sm py-1 text-[10px] font-semibold transition-colors',
            optimisticValue === option.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
            buttonClassName
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
