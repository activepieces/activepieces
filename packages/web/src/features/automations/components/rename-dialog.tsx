import { t } from 'i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type RenameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  isRenaming: boolean;
  title?: string;
};

export const RenameDialog = ({
  open,
  onOpenChange,
  value,
  onChange,
  onConfirm,
  isRenaming,
  title,
}: RenameDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title ?? t('Rename')}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim() && !isRenaming) onConfirm();
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="rename-input">{t('Name')}</Label>
            <Input
              id="rename-input"
              autoFocus
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!value.trim() || isRenaming}
              loading={isRenaming}
            >
              {t('Rename')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
