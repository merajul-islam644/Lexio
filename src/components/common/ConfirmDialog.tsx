import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogBody } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';

/** Confirmation dialog for destructive actions. */
export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onOpenChange }: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocalization();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader title={title} />
        <DialogBody>
          <p className="pb-1.5 text-[14px] text-fg2">{message}</p>
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{t('action.cancel', 'Cancel')}</Button>
          <Button variant="destructive" onClick={() => { onConfirm(); onOpenChange(false); }}>
            {confirmLabel ?? t('action.delete', 'Delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
