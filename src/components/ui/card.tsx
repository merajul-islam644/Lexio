import * as React from 'react';
import { cn } from '@/utils/cn';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-card border border-line bg-surface p-5 md:p-[22px]', className)} {...props} />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mb-3.5 flex items-baseline justify-between gap-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-[16.5px] font-semibold', className)} {...props} />;
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-2', className)} {...props} />;
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse rounded-xl bg-surface2', className)}
      role="status"
      aria-label="Loading"
    />
  );
}

export function Progress({ value, max = 100, success = false, className, barClassName }: {
  value: number;
  max?: number;
  success?: boolean;
  className?: string;
  barClassName?: string;
}) {
  const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100));
  return (
    <div
      className={cn('h-2 overflow-hidden rounded-full bg-surface2', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div
        className={cn('h-full rounded-full bg-accent transition-[width] duration-400', success && 'bg-success', barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function EmptyState({ icon, title, text, action, small = false, tone = 'accent' }: {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action?: React.ReactNode;
  small?: boolean;
  tone?: 'accent' | 'success';
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-line2 text-center',
        small ? 'gap-1.5 px-5 py-7' : 'gap-2 px-6 py-12',
      )}
      style={{
        backgroundImage: 'radial-gradient(circle, var(--line) 1px, transparent 1.5px)',
        backgroundSize: small ? '13px 13px' : '17px 17px',
        backgroundPosition: 'center',
      }}
    >
      <div
        className={cn(
          'mb-1 flex items-center justify-center rounded-full ring-4',
          small ? 'h-10 w-10 [&_svg]:h-5 [&_svg]:w-5' : 'h-12 w-12 [&_svg]:h-6 [&_svg]:w-6',
          tone === 'success'
            ? 'bg-success-soft text-success-strong ring-success-soft/40'
            : 'bg-accent-soft text-accent-strong ring-accent-soft/40',
        )}
      >
        {icon}
      </div>
      <p className={cn('font-semibold text-fg', small ? 'text-[13.5px]' : 'text-[15px]')}>{title}</p>
      {text ? <p className={cn('max-w-[400px] text-fg2', small ? 'text-[12.5px]' : 'text-[13.5px]')}>{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex max-w-[560px] items-center gap-3 rounded-xl border border-danger bg-danger-soft px-4 py-4"
    >
      <p className="text-[13.5px] text-danger-strong">{message}</p>
      {onRetry ? (
        <ButtonishRetry onRetry={onRetry} />
      ) : null}
    </div>
  );
}

function ButtonishRetry({ onRetry }: { onRetry: () => void }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className="ml-auto shrink-0 rounded-btn border border-line bg-surface px-2.5 py-1 text-[12.5px] font-semibold hover:bg-surface2"
    >
      Try again
    </button>
  );
}
