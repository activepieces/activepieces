import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  EmbedSubdomainStatus,
  SigningKey,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import {
  Globe,
  Key,
  ListChecks,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';

import {
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { RefreshFailedNote } from '@/components/custom/refresh-failed-note';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { SkeletonList } from '@/components/ui/skeleton';
import {
  embedSubdomainQueries,
  signingKeyQueries,
} from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { sampleData } from '../../sample-data';

import { Stepper, StepKind, StepDef } from './stepper';
import { AllowedDomainsStep } from './steps/allowed-domains-step';
import { DnsStep } from './steps/dns-step';
import { HostnameStep, RemoveEmbedDomainButton } from './steps/hostname-step';
import { SigningKeysStep } from './steps/signing-keys-step';

const EmbedPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCloud = edition === ApEdition.CLOUD;

  const {
    subdomain,
    isLoading: isSubdomainLoading,
    isLoadingError: isSubdomainError,
    isRefetchError: isSubdomainRefetchError,
    dataUpdatedAt: subdomainUpdatedAt,
    refetch: refetchSubdomain,
  } = embedSubdomainQueries.useCurrentEmbedSubdomain();
  const {
    data,
    isLoading: isKeysLoading,
    isLoadingError: isKeysError,
    refetch,
  } = signingKeyQueries.useSigningKeys();
  const isSample = !platform.plan.embeddingEnabled;
  const signingKeys: SigningKey[] = isSample
    ? sampleData.signingKeys()
    : data?.data ?? [];

  const isLoading = (isCloud && isSubdomainLoading) || isKeysLoading;

  const allowedEmbedOrigins = platform.allowedEmbedOrigins ?? [];
  const trialEndsAt = platform.selfServeTrial?.endsAt;
  const showActivepiecesAiTrialNote =
    isCloud && !isNil(trialEndsAt) && dayjs(trialEndsAt).isAfter(dayjs());

  const allSteps: Record<StepKind, StepDef> = {
    hostname: {
      kind: 'hostname',
      title: t('Enter the embed URL'),
      icon: Globe,
    },
    dns: {
      kind: 'dns',
      title: t('Verify the DNS records'),
      icon: ShieldCheck,
    },
    'allowed-domains': {
      kind: 'allowed-domains',
      title: t('Add allowed domains'),
      icon: ListChecks,
    },
    'signing-keys': {
      kind: 'signing-keys',
      title: t('Add signing keys'),
      icon: Key,
    },
  };

  const steps: StepDef[] = isCloud
    ? [
        allSteps.hostname,
        allSteps.dns,
        allSteps['allowed-domains'],
        allSteps['signing-keys'],
      ]
    : [allSteps['allowed-domains'], allSteps['signing-keys']];

  const completionByKind: Record<StepKind, boolean> = {
    hostname: !!subdomain,
    dns: subdomain?.status === EmbedSubdomainStatus.ACTIVE,
    'allowed-domains': allowedEmbedOrigins.length > 0,
    'signing-keys': signingKeys.length > 0,
  };

  const stepCompletion = steps.map((step) => completionByKind[step.kind]);

  const firstIncompleteIndex = stepCompletion.findIndex((done) => !done);
  const activeStepIndex =
    firstIncompleteIndex === -1
      ? stepCompletion.length - 1
      : firstIncompleteIndex;

  const [viewingIndex, setViewingIndex] = useState<number | null>(null);
  const displayedIndex =
    viewingIndex !== null && viewingIndex < activeStepIndex
      ? viewingIndex
      : activeStepIndex;

  const handleStepClick = (index: number) => {
    if (index > activeStepIndex) return;
    setViewingIndex(index === activeStepIndex ? null : index);
  };

  const description = isCloud
    ? t(
        'Run embedded workflows under your own domain — four quick steps to get set up.',
      )
    : t(
        'Configure who can embed your workflows and create the signing keys to authenticate sessions.',
      );

  const displayedStep = steps[displayedIndex];
  const subdomainStepFailed =
    isSubdomainError &&
    (displayedStep?.kind === 'hostname' || displayedStep?.kind === 'dns');

  return (
    <AdminPage
      width="content"
      lockedNotice={
        isSample && isCloud && subdomain ? (
          <Alert
            variant="warning"
            className="has-data-[slot=alert-action]:pr-40"
          >
            <TriangleAlert className="size-4" />
            <AlertTitle>
              {t('{hostname} is still set as your embed domain', {
                hostname: subdomain.hostname,
              })}
            </AlertTitle>
            <AlertDescription>
              {t('Links already use the default domain.')}
            </AlertDescription>
            <AlertAction className="top-1/2 right-4 -translate-y-1/2">
              <RemoveEmbedDomainButton hostname={subdomain.hostname} />
            </AlertAction>
          </Alert>
        ) : undefined
      }
    >
      <AdminPageHeader
        title={t('Embed Onboarding')}
        description={
          <>
            {description}{' '}
            <a
              {...adminControl(AdminControl.EMBEDDING_DOCS_LINK)}
              href="https://www.activepieces.com/docs/embedding/overview"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-11 underline"
            >
              {t('Read more')}
            </a>
          </>
        }
        resources={adminPageResources.embedding}
      />

      {showActivepiecesAiTrialNote && (
        <Alert>
          <Sparkles className="size-4" />
          <AlertTitle>{t('Activepieces AI is on for your trial')}</AlertTitle>
          <AlertDescription>
            {t(
              "Plans that include Embedding don't usually come with the Activepieces AI provider. You can use both together only during the trial.",
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[14rem_1fr]">
        <Stepper
          steps={steps}
          completion={stepCompletion}
          activeStepIndex={activeStepIndex}
          displayedIndex={displayedIndex}
          onStepClick={handleStepClick}
        />

        <div className="min-w-0 space-y-4">
          {isSubdomainRefetchError && (
            <RefreshFailedNote updatedAt={subdomainUpdatedAt} />
          )}
          {isLoading ? (
            <SkeletonList numberOfItems={3} className="w-full h-[72px]" />
          ) : subdomainStepFailed ? (
            <DataFetchErrorState
              entity={t('the embed subdomain')}
              onRetry={refetchSubdomain}
            />
          ) : displayedStep?.kind === 'hostname' ? (
            <HostnameStep subdomain={subdomain} />
          ) : displayedStep?.kind === 'dns' ? (
            <DnsStep subdomain={subdomain} />
          ) : displayedStep?.kind === 'allowed-domains' ? (
            <AllowedDomainsStep allowedEmbedOrigins={allowedEmbedOrigins} />
          ) : displayedStep?.kind === 'signing-keys' ? (
            <SigningKeysStep
              signingKeys={signingKeys}
              isLoading={isKeysLoading}
              isError={isKeysError}
              refetch={refetch}
            />
          ) : null}
        </div>
      </div>
    </AdminPage>
  );
};

EmbedPage.displayName = 'EmbedPage';
export { EmbedPage };
