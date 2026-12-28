import { formErrors } from '@activepieces/core-utils';
import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { appConnectionsMutations } from '../hooks/app-connections-hooks';

function RenameConnectionButton({
  connection,
  userHasPermissionToRename,
  onRenamed,
}: RenameConnectionButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('Rename')}
            data-testid="connection-rename"
            disabled={!userHasPermissionToRename}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setOpen(true);
            }}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {!userHasPermissionToRename ? t('Permission needed') : t('Edit')}
        </TooltipContent>
      </Tooltip>
      <RenameConnectionDialog
        connection={connection}
        open={open}
        onOpenChange={setOpen}
        onRenamed={onRenamed}
      />
    </>
  );
}

function RenameConnectionDialog({
  connection,
  open,
  onOpenChange,
  onRenamed,
}: RenameConnectionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Rename connection')}</DialogTitle>
        </DialogHeader>
        <RenameConnectionForm
          key={open ? 'open' : 'closed'}
          connection={connection}
          onOpenChange={onOpenChange}
          onRenamed={onRenamed}
        />
      </DialogContent>
    </Dialog>
  );
}

function RenameConnectionForm({
  connection,
  onOpenChange,
  onRenamed,
}: Omit<RenameConnectionDialogProps, 'open'>) {
  const form = useForm<RenameConnectionSchema>({
    resolver: zodResolver(RenameConnectionSchema),
    defaultValues: { displayName: connection.displayName },
    mode: 'onChange',
  });

  const { mutate: renameConnection, isPending } =
    appConnectionsMutations.useRenameAppConnection({
      connection,
      renameConnectionForm: form,
      onRenamed: () => {
        onRenamed();
        onOpenChange(false);
      },
    });

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => renameConnection(values))}
      >
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <Label htmlFor="connection-display-name">{t('Name')}</Label>
              <Input {...field} id="connection-display-name" autoFocus />
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" loading={isPending}>
            {t('Rename')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

const RenameConnectionSchema = z.object({
  displayName: z.string().trim().min(1, formErrors.required),
});

export { RenameConnectionButton, RenameConnectionDialog };

type RenameConnectionSchema = z.infer<typeof RenameConnectionSchema>;

type RenameConnectionButtonProps = {
  connection: AppConnectionWithoutSensitiveData;
  userHasPermissionToRename: boolean;
  onRenamed: () => void;
};

type RenameConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenamed: () => void;
};
