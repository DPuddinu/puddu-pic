import * as React from 'react';
import { Button as ButtonPrimitive } from '@base-ui/react/button';

import { cn } from '@/shared/lib/utils';
import { buttonVariants, type ButtonVariantProps } from '@/shared/ui/button-variants';

const Button = React.forwardRef<HTMLButtonElement, ButtonPrimitive.Props & ButtonVariantProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    return (
      <ButtonPrimitive
        ref={ref}
        suppressHydrationWarning
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button };
