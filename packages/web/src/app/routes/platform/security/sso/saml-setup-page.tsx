import {
  ApFlagId,
  EmailDomainWithUsage,
  formErrors,
  PlatformWithoutSensitiveData,
  SsoDomainVerificationStatus,
  SsoProviderStatus,
  SsoProviderSummary,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';

import {
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
  SettingsRow,
  adminPageResources,
} from '@/app/components/admin';
import { DomainVerification } from '@/app/routes/platform/security/sso/domain-verification';
import { FormActions } from '@/app/routes/platform/security/sso/form-actions';
import { MethodConfirmDialog } from '@/app/routes/platform/security/sso/method-confirm-dialog';
import { SamlDeletionWarning } from '@/app/routes/platform/security/sso/saml-deletion-warning';
import { signInPeopleCopy } from '@/app/routes/platform/security/sso/sign-in-people-copy';
import { ssoPaths } from '@/app/routes/platform/security/sso/sso-paths';
import { useSignInMethods } from '@/app/routes/platform/security/sso/use-sign-in-methods';
import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  emailDomainQueries,
  ssoProviderMutations,
  ssoProviderQueries,
} from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export const SamlSetupPage = () => {
  const domainsQuery = emailDomainQueries.useEmailDomains();
  const providerQuery = ssoProviderQueries.useSamlProvider();
  if (domainsQuery.isLoading || providerQuery.isLoading) {
    return null;
  }
  if (domainsQuery.isError && !domainsQuery.data) {
    return (
      <DataFetchErrorState
        entity={t('domains')}
        onRetry={() => domainsQuery.refetch()}
      />
    );
  }
  if (providerQuery.isError && providerQuery.data === undefined) {
    return (
      <DataFetchErrorState
        entity={t('single sign-on settings')}
        onRetry={() => providerQuery.refetch()}
      />
    );
  }
  return (
    <SamlSetup
      domains={domainsQuery.data ?? []}
      provider={providerQuery.data ?? null}
    />
  );
};

const SamlSetup = ({
  domains,
  provider,
}: {
  domains: EmailDomainWithUsage[];
  provider: SsoProviderSummary | null;
}) => {
  const { platform, refetch } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const connected = provider !== null;
  const shownDomain =
    domains.find(
      (emailDomain) =>
        emailDomain.verificationStatus === SsoDomainVerificationStatus.VERIFIED,
    ) ??
    domains[0] ??
    null;
  const domainVerified =
    shownDomain?.verificationStatus === SsoDomainVerificationStatus.VERIFIED;
  const [step, setStep] = useState<WizardStep>(
    connected || domainVerified ? 'saml' : 'domain',
  );

  return (
    <AdminPage width="content">
      <AdminPageHeader
        title={t('Single sign-on')}
        description={t('Connect a SAML 2.0 identity provider.')}
        back={{ label: t('Authentication'), to: ssoPaths.authentication }}
        resources={adminPageResources.sso}
      />
      <SettingsPanel>
        <SamlWizard
          provider={provider}
          shownDomain={shownDomain}
          domainVerified={domainVerified}
          step={step}
          onStepChange={setStep}
          refetch={refetch}
          onClose={() => navigate(ssoPaths.authentication)}
        />
      </SettingsPanel>
      {provider && step === 'saml' && (
        <RemoveSamlSetupRow
          platform={platform}
          provider={provider}
          emailDomains={domains}
          refetch={refetch}
          onRemoved={() => navigate(ssoPaths.authentication)}
        />
      )}
    </AdminPage>
  );
};

const RemoveSamlSetupRow = ({
  platform,
  provider,
  emailDomains,
  refetch,
  onRemoved,
}: {
  platform: PlatformWithoutSensitiveData;
  provider: SsoProviderSummary;
  emailDomains: EmailDomainWithUsage[];
  refetch: () => Promise<void>;
  onRemoved: () => void;
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const samlIsOnlyMethod =
    useSignInMethods(platform).isOnlyWorkingMethod('saml');
  const { mutate: removeSetup, isPending } =
    ssoProviderMutations.useRemoveSamlSetup({
      refetchPlatform: refetch,
      onSuccess: () => {
        toast.success(t('SAML setup deleted'), { duration: 3000 });
        onRemoved();
      },
      onError: (error) => {
        toast.error(
          api.extractServerErrorMessage(
            error,
            t("Couldn't delete the SAML setup"),
          ),
        );
      },
    });

  return (
    <SettingsPanel flush>
      <SettingsRow
        title={t('Delete SAML setup')}
        description={t(
          'Deletes the SAML setup. Your verified domain stays, so you can set it up again later. To pause single sign-on instead, turn it off on the Authentication page.',
        )}
      >
        <Button
          {...adminControl(AdminControl.SSO_SAML_DISABLE_RUN)}
          type="button"
          variant="destructive"
          size="sm"
          onClick={() => setConfirmOpen(true)}
        >
          {t('Delete')}
        </Button>
      </SettingsRow>
      <MethodConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('Delete SAML setup?')}
        description={
          provider.status === SsoProviderStatus.ENABLED
            ? signInPeopleCopy.whoLosesSso({ emailDomains })
            : t(
                'Single sign-on is already off, so no one has to change how they sign in.',
              )
        }
        warning={<SamlDeletionWarning blocked={samlIsOnlyMethod} />}
        confirmDisabled={samlIsOnlyMethod}
        confirmLabel={t('Delete')}
        destructive
        isPending={isPending}
        controlId={AdminControl.SSO_SAML_DISABLE_CONFIRM}
        confirmText="delete"
        onConfirm={() => removeSetup(provider.id)}
      />
    </SettingsPanel>
  );
};

const SamlWizard = ({
  provider,
  shownDomain,
  domainVerified,
  step,
  onStepChange: setStep,
  refetch,
  onClose,
}: {
  provider: SsoProviderSummary | null;
  shownDomain: EmailDomainWithUsage | null;
  domainVerified: boolean;
  step: WizardStep;
  onStepChange: (step: WizardStep) => void;
  refetch: () => Promise<void>;
  onClose: () => void;
}) => {
  const samlUnlocked = domainVerified || provider !== null;
  return (
    <>
      <StepIndicator
        step={step}
        samlLocked={!samlUnlocked}
        onSelect={setStep}
      />
      <div className={cn(step !== 'domain' && 'hidden')}>
        <DomainStep
          shownDomain={shownDomain}
          refetch={refetch}
          canContinue={samlUnlocked}
          onVerified={() => setStep('saml')}
          onNext={() => setStep('saml')}
        />
      </div>
      <div className={cn(step !== 'saml' && 'hidden')}>
        <SamlStep
          provider={provider}
          domainVerified={domainVerified}
          refetch={refetch}
          onBack={() => setStep('domain')}
          onClose={onClose}
        />
      </div>
    </>
  );
};

const StepIndicator = ({
  step,
  samlLocked,
  onSelect,
}: {
  step: WizardStep;
  samlLocked: boolean;
  onSelect: (step: WizardStep) => void;
}) => (
  <div className="flex items-center gap-3 text-xs text-gray-11">
    <StepButton
      number={1}
      label={t('Domain')}
      active={step === 'domain'}
      onClick={() => onSelect('domain')}
    />
    <div className="h-px w-6 bg-gray-6" />
    <StepButton
      number={2}
      label={t('SAML 2.0')}
      active={step === 'saml'}
      disabled={samlLocked}
      onClick={() => onSelect('saml')}
    />
  </div>
);

const StepButton = ({
  number,
  label,
  active,
  disabled = false,
  onClick,
}: {
  number: number;
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-current={active ? 'step' : undefined}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'flex items-center gap-2 rounded-md hover:text-gray-12 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50 disabled:pointer-events-none disabled:opacity-50',
      active && 'font-medium text-gray-12',
    )}
  >
    <span
      className={cn(
        'flex size-5 items-center justify-center rounded-full border text-xs',
        active ? 'border-accent-9 bg-accent-9 text-on-accent' : 'border-gray-7',
      )}
    >
      {number}
    </span>
    {label}
  </button>
);

const DomainStep = ({
  shownDomain,
  refetch,
  canContinue,
  onVerified,
  onNext,
}: {
  shownDomain: EmailDomainWithUsage | null;
  refetch: () => Promise<void>;
  canContinue: boolean;
  onVerified: () => void;
  onNext: () => void;
}) => {
  const verified =
    shownDomain?.verificationStatus === SsoDomainVerificationStatus.VERIFIED;

  return (
    <DomainVerification
      emailDomain={shownDomain}
      refetchPlatform={refetch}
      onAdded={() => undefined}
      onLocked={() =>
        toast.error(
          t('Your plan includes one domain. Remove it to add another.'),
        )
      }
      onVerified={onVerified}
      nextAction={
        <Button
          type="button"
          variant={verified ? 'default' : 'outline'}
          disabled={!canContinue}
          onClick={onNext}
        >
          {t('Next')}
        </Button>
      }
    />
  );
};

const SamlStep = ({
  provider,
  domainVerified,
  refetch,
  onBack,
  onClose,
}: {
  provider: SsoProviderSummary | null;
  domainVerified: boolean;
  refetch: () => Promise<void>;
  onBack: () => void;
  onClose: () => void;
}) => {
  const form = useForm<Saml2FormValues>({
    resolver: zodResolver(Saml2FormValues),
    defaultValues: { idpMetadata: '', idpCertificate: '' },
    mode: 'onChange',
  });

  const { data: samlAcs } = flagsHooks.useFlag<string>(
    ApFlagId.SAML_AUTH_ACS_URL,
  );

  const connected = provider !== null;
  const { mutate, isPending } = ssoProviderMutations.useSaveSamlSetup({
    refetchPlatform: refetch,
    onSuccess: () => {
      toast.success(
        provider?.status === SsoProviderStatus.DISABLED
          ? t('Single sign-on setup saved. It stays off until you turn it on.')
          : t('Single sign-on settings updated'),
        { duration: 3000 },
      );
      onClose();
    },
    onError: (error) => {
      form.setError('root.serverError', {
        type: 'manual',
        message: api.extractServerErrorMessage(
          error,
          t("Couldn't save single sign-on settings"),
        ),
      });
    },
  });

  return (
    <div className="flex flex-col gap-6">
      {samlAcs && (
        <StepSection title={t('Copy these into your identity provider')}>
          <div className="flex min-w-0 flex-col gap-2">
            <Label>{t('Single sign-on URL')}</Label>
            <CopyToClipboardInput
              textToCopy={samlAcs}
              useInput={true}
              controlId={AdminControl.SSO_SAML_ACS_URL_COPY}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label>{t('Audience URI (SP Entity ID)')}</Label>
            <CopyToClipboardInput
              textToCopy={SAML_ENTITY_ID}
              useInput={true}
              controlId={AdminControl.SSO_SAML_ENTITY_ID_COPY}
            />
          </div>
        </StepSection>
      )}

      <Form {...form}>
        <form
          className="flex flex-col gap-6"
          onSubmit={form.handleSubmit((data) => {
            mutate({ id: provider?.id ?? null, config: data });
          })}
        >
          <StepSection
            title={t('Paste these from your identity provider')}
            description={
              connected
                ? t('To change the identity provider, paste both values again.')
                : undefined
            }
            divided={!!samlAcs}
          >
            <FormField
              name="idpMetadata"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <FormLabel>{t('Identity provider metadata')}</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      required
                      rows={6}
                      placeholder={
                        connected
                          ? t('Saved. Paste new metadata to replace it.')
                          : undefined
                      }
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Paste the metadata XML contents or the metadata URL provided by your identity provider.',
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="idpCertificate"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <FormLabel>{t('Identity provider certificate')}</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      required
                      placeholder={
                        connected
                          ? t('Saved. Paste a new certificate to replace it.')
                          : undefined
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </StepSection>
          {!domainVerified && !connected && (
            <Alert variant="warning">
              <TriangleAlert className="size-4" />
              <AlertDescription>
                {t(
                  'Verify your domain before saving. You can already copy the values above into your identity provider.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {form?.formState?.errors?.root?.serverError && (
            <FormMessage>
              {form.formState.errors.root.serverError.message}
            </FormMessage>
          )}

          <FormActions>
            <Button variant="outline" type="button" onClick={onBack}>
              {t('Back')}
            </Button>
            <Button
              {...adminControl(AdminControl.SSO_SAML_CONFIG_SUBMIT)}
              loading={isPending}
              disabled={
                (!domainVerified && !connected) || !form.formState.isValid
              }
              type="submit"
            >
              {t('Save')}
            </Button>
          </FormActions>
        </form>
      </Form>
    </div>
  );
};

const StepSection = ({
  title,
  description,
  divided = false,
  children,
}: {
  title: string;
  description?: string;
  divided?: boolean;
  children: ReactNode;
}) => (
  <section className={cn('flex flex-col gap-4', divided && 'border-t pt-6')}>
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-gray-12">{title}</h3>
      {description && <p className="text-sm text-gray-11">{description}</p>}
    </div>
    {children}
  </section>
);

const SAML_ENTITY_ID = 'Activepieces';

const Saml2FormValues = z.object({
  idpMetadata: z.string().min(1, formErrors.required),
  idpCertificate: z.string().min(1, formErrors.required),
});
type Saml2FormValues = z.infer<typeof Saml2FormValues>;

type WizardStep = 'domain' | 'saml';
