import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold leading-[1.6] whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'bg-surface2 text-fg2',
        accent: 'bg-accent-soft text-accent-strong',
        success: 'bg-success-soft text-success-strong',
        warning: 'bg-warning-soft text-warning-strong',
        danger: 'bg-danger-soft text-danger-strong',
        easy: 'bg-success-soft text-success-strong',
        medium: 'bg-surface2 text-fg2',
        hard: 'bg-danger-soft text-danger-strong',
        reasonForgotten: 'bg-warning-soft text-warning-strong',
        reasonDue: 'bg-accent-soft text-accent-strong',
        reasonHard: 'bg-danger-soft text-danger-strong',
        reasonNew: 'bg-success-soft text-success-strong',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function LevelTag({ level, className }: { level: string; className?: string }) {
  return (
    <span className={cn(
      'inline-flex h-[22px] min-w-8 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2',
      className,
    )}>
      {level}
    </span>
  );
}

export function LangMark({ mark, small = false, className }: { mark: string; small?: boolean; className?: string }) {
  return (
    <span className={cn(
      'inline-flex items-center justify-center rounded-md bg-accent-soft px-1.5 font-bold tracking-wide text-accent-strong',
      small ? 'h-5 min-w-6 text-[10.5px]' : 'h-6 min-w-[30px] text-[11.5px]',
      className,
    )}>
      {mark}
    </span>
  );
}

export function StatChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[13px] text-fg2', className)}>
      {children}
    </span>
  );
}
