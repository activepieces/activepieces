import {
  AppConnectionWithoutSensitiveData,
  formErrors,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

import { appConnectionsMutations } from '../hooks/app-connections-hooks';

export function RenameConnectionDialog({
  connection,
  open,
  onOpenChange,
  onRenamed,
}: RenameConnectionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-[400px]">
        <DialogHeader className="mb-0">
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
      setIsRenameDialogOpen: onOpenChange,
      renameConnectionForm: form,
      refetch: onRenamed,
    });
  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((data) =>
          renameConnection({ displayName: data.displayName.trim() }),
        )}
      >
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input {...field} autoFocus />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter className="mt-0">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" loading={isPending}>
            {t('Rename connection')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

const RenameConnectionSchema = z.object({
  displayName: z.string().trim().min(1, formErrors.required),
});

type RenameConnectionSchema = z.infer<typeof RenameConnectionSchema>;

type RenameConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenamed: () => void;
};
