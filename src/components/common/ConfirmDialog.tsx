import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogBody } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

/** Confirmation dialog for destructive actions. */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onOpenChange }: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader title={title} />
        <DialogBody>
          <p className="pb-1.5 text-[14px] text-fg2">{message}</p>
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={() => { onConfirm(); onOpenChange(false); }}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
