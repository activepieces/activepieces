import { ErrorCode } from '@activepieces/core-utils';
import { formErrors, isNil } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { internalErrorToast } from '@/components/ui/sonner';
import { pieceSetMutations } from '@/features/piece-sets';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';

export const EditPieceSetDialog = ({
  open,
  onOpenChange,
  id,
  currentName,
  currentKey,
}: EditPieceSetDialogProps) => {
  const update = pieceSetMutations.useUpdatePieceSet({
    meta: { inlineError: true },
  });
  const changeOpen = (next: boolean) => {
    if (!update.isPending) {
      onOpenChange(next);
    }
  };
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        className={adminLayout.dialog.sm}
        showCloseButton={!update.isPending}
      >
        <DialogHeader>
          <DialogTitle>{t('Edit set')}</DialogTitle>
        </DialogHeader>
        <EditPieceSetForm
          key={open ? 'open' : 'closed'}
          update={update}
          onClose={() => onOpenChange(false)}
          id={id}
          currentName={currentName}
          currentKey={currentKey}
        />
      </DialogContent>
    </Dialog>
  );
};

const EditPieceSetForm = ({
  update,
  onClose,
  id,
  currentName,
  currentKey,
}: EditPieceSetFormProps) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const showEmbedKey = platform.plan.embeddingEnabled;
  const form = useForm<FormValues>({
    resolver: zodResolver(
      buildFormSchema({ keyRequired: showEmbedKey && !isNil(currentKey) }),
    ),
    defaultValues: defaultFormValues({ currentName, currentKey }),
    mode: 'onChange',
  });
  const keyValue = form.watch('key');

  const { mutate: updateSet, isPending } = update;

  const handleSubmit = ({ name, key }: FormValues) => {
    updateSet(
      {
        id,
        request: {
          name,
          key: showEmbedKey ? key || undefined : undefined,
        },
      },
      {
        onSuccess: onClose,
        onError: (error, { request }) => {
          if (
            !isNil(request.key) &&
            api.isApError(error, ErrorCode.VALIDATION)
          ) {
            form.setError('key', {
              type: 'manual',
              message: t('Embed key already used'),
            });
            return;
          }
          internalErrorToast({ error, title: t("Couldn't save changes") });
        },
      },
    );
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(handleSubmit)}
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {showEmbedKey && (
          <FormField
            control={form.control}
            name="key"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Embed key')}</FormLabel>
                <div className="relative">
                  <FormControl>
                    <Input
                      {...field}
                      className="pr-10 font-mono"
                      placeholder={t('e.g. my-set')}
                    />
                  </FormControl>
                  <CopyButton
                    value={keyValue}
                    variant="ghost"
                    size="icon-xs"
                    className="absolute top-1 right-1"
                    disabled={keyValue.length === 0}
                  />
                </div>
                <FormDescription>
                  {t('Embed tokens use this key to pick the set.')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            {...adminControl(AdminControl.PIECE_SETS_SAVE_SUBMIT)}
            type="submit"
            loading={isPending}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

function defaultFormValues({
  currentName,
  currentKey,
}: {
  currentName: string;
  currentKey: string | null;
}): FormValues {
  return { name: currentName, key: currentKey ?? '' };
}

function buildFormSchema({ keyRequired }: { keyRequired: boolean }) {
  return z.object({
    name: z.string().min(1, { message: formErrors.required }),
    key: keyRequired
      ? z.string().min(1, { message: formErrors.required })
      : z.string(),
  });
}

type FormValues = z.infer<ReturnType<typeof buildFormSchema>>;

type EditPieceSetDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  currentName: string;
  currentKey: string | null;
};

type EditPieceSetFormProps = Omit<
  EditPieceSetDialogProps,
  'open' | 'onOpenChange'
> & {
  update: ReturnType<typeof pieceSetMutations.useUpdatePieceSet>;
  onClose: () => void;
};
