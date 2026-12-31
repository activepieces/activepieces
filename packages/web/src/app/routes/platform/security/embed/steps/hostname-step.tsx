import {
  EmbedSubdomain,
  GenerateEmbedSubdomainRequest,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Trans } from 'react-i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { embedSubdomainMutations } from '@/features/platform-admin';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';

import { StepShell } from '../stepper';

export const HostnameStep = ({
  subdomain,
}: {
  subdomain: EmbedSubdomain | undefined;
}) => {
  return (
    <StepShell
      title={t('Enter the embed URL')}
      description={t(
        "Pick the domain you'll embed in your website. It will be visible inside workflows.",
      )}
    >
      {subdomain ? (
        <EmbedHostnameSummary subdomain={subdomain} />
      ) : (
        <EmbedHostnameForm />
      )}
    </StepShell>
  );
};

const EmbedHostnameForm = () => {
  const form = useForm<GenerateEmbedSubdomainRequest>({
    resolver: zodResolver(GenerateEmbedSubdomainRequest),
    defaultValues: { hostname: '' },
    mode: 'onChange',
  });

  const { mutate, isPending } = embedSubdomainMutations.useUpsert({
    onError: (error) => {
      form.setError('root.serverError', {
        type: 'manual',
        message: apiErrors.userFacingMessage(error, t("Couldn't save domain")),
      });
    },
  });

  const handleSubmit = (values: GenerateEmbedSubdomainRequest) => {
    form.clearErrors('root.serverError');
    mutate(values);
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="flex flex-col gap-3"
      >
        <FormField
          name="hostname"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Domain')}</FormLabel>
              <Input {...field} placeholder="flows.acme.com" />
              <p className="text-xs text-gray-11">
                {t('Use a subdomain you control, like flows.acme.com')}
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <p className="text-sm text-danger-11">
            {form.formState.errors.root.serverError.message}
          </p>
        )}
        <div className="flex justify-end mt-6">
          <Button
            {...adminControl(AdminControl.EMBEDDING_HOSTNAME_SUBMIT)}
            type="submit"
            size="sm"
            disabled={isPending}
          >
            {isPending && <Loader2 className="size-4 animate-spin mr-2" />}
            {t('Save domain')}
          </Button>
        </div>
      </form>
    </Form>
  );
};

const EmbedHostnameSummary = ({ subdomain }: { subdomain: EmbedSubdomain }) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { mutateAsync, isPending } = embedSubdomainMutations.useUpsert({
    meta: { inlineError: true },
  });

  const form = useForm<GenerateEmbedSubdomainRequest>({
    resolver: zodResolver(GenerateEmbedSubdomainRequest),
    defaultValues: { hostname: subdomain.hostname },
    mode: 'onChange',
  });

  const hostnameValue = form.watch('hostname');
  const isDirty = hostnameValue.trim() !== subdomain.hostname;

  const handleConfirm = async () => {
    await mutateAsync({ hostname: hostnameValue.trim() });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(() => setConfirmOpen(true))}
        className="flex flex-col gap-3"
      >
        <FormField
          name="hostname"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Domain')}</FormLabel>
              <Input {...field} placeholder="flows.acme.com" />
              <p className="text-xs text-gray-11">
                {t('Use a subdomain you control, like flows.acme.com')}
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2 mt-6">
          <RemoveEmbedDomainButton hostname={subdomain.hostname} />
          <Button
            {...adminControl(AdminControl.EMBEDDING_HOSTNAME_UPDATE_OPEN)}
            type="submit"
            size="sm"
            disabled={!isDirty || isPending}
          >
            {isPending && <Loader2 className="size-4 animate-spin mr-2" />}
            {t('Update')}
          </Button>
        </div>
        <ConfirmationDeleteDialog
          errorTitle={t("Couldn't change domain")}
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={t('Change embed domain?')}
          message={t(
            "Your current domain will stop working and you'll need to add new DNS records to verify the new one. Allowed websites and signing keys will be kept.",
          )}
          warning={t('This action cannot be undone.')}
          buttonText={t('Update domain')}
          pendingText={t('Updating…')}
          entityName={t('domain')}
          mutationFn={handleConfirm}
          controlId={AdminControl.EMBEDDING_HOSTNAME_UPDATE_CONFIRM}
        />
      </form>
    </Form>
  );
};

const EMPHASIS = { b: <span className="font-medium text-gray-12" /> };

export const RemoveEmbedDomainButton = ({ hostname }: { hostname: string }) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { mutateAsync } = embedSubdomainMutations.useRemove();

  return (
    <>
      <Button
        {...adminControl(AdminControl.EMBEDDING_HOSTNAME_REMOVE_OPEN)}
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setConfirmOpen(true)}
      >
        {t('Remove domain')}
      </Button>
      <ConfirmationDeleteDialog
        errorTitle={t("Couldn't remove domain")}
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('Remove embed domain?')}
        message={
          <Trans
            i18nKey="Webhook, form, chat and approval links switch to the <b>default domain</b>. Links already shared still point to <b>{hostname}</b> and <b>stop working right away</b>."
            values={{ hostname }}
            components={EMPHASIS}
          />
        }
        buttonText={t('Remove domain')}
        pendingText={t('Removing…')}
        showToast
        entityName={hostname}
        mutationFn={async () => {
          await mutateAsync();
        }}
        controlId={AdminControl.EMBEDDING_HOSTNAME_REMOVE_CONFIRM}
      />
    </>
  );
};
