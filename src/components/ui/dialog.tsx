import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

function DialogContent({ className, children, size = 'md', ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[90] overflow-y-auto bg-[rgba(13,16,26,0.44)] backdrop-blur-[2px] transition-opacity data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 dark:bg-[rgba(2,4,10,0.6)]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-[90] flex max-h-[90vh] w-[calc(100%-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-line bg-surface shadow-float outline-none',
          size === 'sm' && 'max-w-[400px]',
          size === 'md' && 'max-w-[560px]',
          size === 'lg' && 'max-w-[760px]',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ title, onClose, className }: { title: React.ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 px-5 pb-3 pt-4', className)}>
      <DialogPrimitive.Title className="min-w-0 wrap-break-word text-[17px] font-semibold">{title}</DialogPrimitive.Title>
      {onClose ? (
        <DialogPrimitive.Close
          aria-label="Close dialog"
          title="Close"
          className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
        >
          <X className="h-[18px] w-[18px]" />
        </DialogPrimitive.Close>
      ) : null}
    </div>
  );
}

const DialogBody = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 pb-5', className)} {...props} />
);

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-wrap items-center gap-2.5 border-t border-line px-5 py-3.5', className)} {...props} />
);

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogPrimitive };
