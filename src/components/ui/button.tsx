import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-btn border border-transparent text-sm font-semibold leading-tight transition-colors select-none disabled:pointer-events-none disabled:opacity-55 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-app',
  {
    variants: {
      variant: {
        default: 'bg-accent text-on-accent hover:bg-accent-strong',
        /** Quiet brand color — tinted, not competing with the primary. */
        soft: 'border-transparent bg-accent-soft text-accent-strong hover:border-accent',
        secondary: 'border-line bg-surface text-fg shadow-panel hover:bg-surface2 hover:border-line2',
        ghost: 'text-fg2 hover:bg-surface2 hover:text-fg',
        ghostDanger: 'text-danger-strong hover:bg-danger-soft',
        destructive: 'bg-danger text-white hover:bg-danger-strong dark:text-[#1d0e0e]',
      },
      size: {
        default: 'px-4 py-2',
        sm: 'px-3 py-1.5 text-[13px] rounded-btn',
        xs: 'px-2.5 py-1 text-[12.5px] rounded-btn gap-1',
        lg: 'px-5 py-3 text-[15px] rounded-card',
        icon: 'h-[38px] w-[38px] rounded-btn',
        iconSm: 'h-[30px] w-[30px] rounded-btn',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = 'Button';

export { Button, buttonVariants };
