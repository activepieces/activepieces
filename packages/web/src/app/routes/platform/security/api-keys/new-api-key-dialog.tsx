import { ApiKeyResponseWithValue } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import { FailureAlert } from '@/components/custom/failure-alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { internalErrorMessage } from '@/components/ui/sonner';
import { apiKeyApi } from '@/features/platform-admin';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';

type NewApiKeyDialogProps = {
  children: React.ReactNode;
  onCreate: () => void;
};
const FormSchema = z.object({
  displayName: z.string().min(1, t('Name is required')),
});

type FormSchema = z.infer<typeof FormSchema>;

export const NewApiKeyDialog = ({
  children,
  onCreate,
}: NewApiKeyDialogProps) => {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState<ApiKeyResponseWithValue | undefined>(
    undefined,
  );
  const form = useForm<FormSchema>({
    defaultValues: { displayName: '' },
    resolver: zodResolver(FormSchema),
  });

  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: () => apiKeyApi.create(form.getValues()),
    onSuccess: (apiKey) => {
      setApiKey(apiKey);
      onCreate();
    },
    meta: {
      inlineError: true,
      success: (_: unknown, apiKey: ApiKeyResponseWithValue) => ({
        verb: 'created',
        name: apiKey.displayName,
      }),
    },
  });

  const changeOpen = (nextOpen: boolean) => {
    if (isPending) {
      return;
    }
    reset();
    form.reset();
    setOpen(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        className={adminLayout.dialog.md}
        showCloseButton={!isPending}
      >
        <DialogHeader>
          <DialogTitle>
            {apiKey ? t('API Key Created') : t('Create API Key')}
          </DialogTitle>
          {!apiKey && (
            <DialogDescription>
              {t(
                'Create a new API key for programmatic access to the platform.',
              )}
            </DialogDescription>
          )}
        </DialogHeader>
        {apiKey && (
          <>
            <div className="p-4">
              <div className="flex flex-col items-start gap-2">
                <span>
                  {t(
                    'Please save this secret key somewhere safe and accessible. For security reasons,',
                  )}{' '}
                  <span className="font-semibold">
                    {t(
                      "you won't be able to view it again after closing this dialog.",
                    )}
                  </span>
                </span>
                <CopyToClipboardInput
                  useInput={true}
                  textToCopy={apiKey.value}
                  fileName={`${apiKey.displayName}`}
                  controlId={AdminControl.API_KEYS_API_KEY_COPY}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                variant={'secondary'}
                onClick={() => {
                  setApiKey(undefined);
                  setOpen(false);
                }}
                type="button"
              >
                {t('Done')}
              </Button>
            </DialogFooter>
          </>
        )}
        {!apiKey && (
          <Form {...form}>
            <form
              className="grid space-y-4"
              onSubmit={form.handleSubmit(() => mutate())}
            >
              <FormField
                control={form.control}
                name="displayName"
                render={({ field }) => (
                  <FormItem className="grid space-y-4">
                    <FormLabel>{t('Name')}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        required
                        placeholder={t('API Key Name')}
                        data-testid="api-keys-name-input"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {error && (
                <FailureAlert
                  title={t("Couldn't create API key")}
                  reason={apiErrors.userFacingMessage(
                    error,
                    internalErrorMessage(),
                  )}
                />
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  type="button"
                  disabled={isPending}
                  onClick={() => changeOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  disabled={isPending}
                  loading={isPending}
                  loadingText={t('Creating…')}
                  {...adminControl(AdminControl.API_KEYS_API_KEY_SUBMIT)}
                >
                  {t('Create')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
};
