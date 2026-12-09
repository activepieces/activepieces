import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  PlatformConfiguration,
  PlatformConfigurationSettings,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router-dom';

import { platformConfigurationApi } from '@/api/platform-configuration-api';
import {
  AdminPage,
  AdminPageHeader,
  SaveBar,
  SettingsPanel,
  SettingsRow,
  adminPageResources,
  useSaveBarGuard,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Form } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import {
  internalErrorMessage,
  internalErrorToast,
} from '@/components/ui/sonner';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformConfigurationHooks } from '@/hooks/platform-configuration-hooks';
import { apiErrors } from '@/lib/api-errors';

import { TelemetrySection } from './telemetry-section';

export const ConfigurationsPage = () => {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const {
    data: configuration,
    isLoading,
    isLoadingError,
    refetch,
  } = platformConfigurationHooks.useCurrentPlatformConfiguration({
    refetchOnMount: 'always',
    meta: { loadSubsetOptions: {} },
  });

  if (edition === ApEdition.CLOUD) {
    return <Navigate to="/platform/workers" replace />;
  }

  if (isLoadingError) {
    return (
      <AdminPage width="content">
        <ConfigurationsHeader />
        <DataFetchErrorState entity={t('configurations')} onRetry={refetch} />
      </AdminPage>
    );
  }

  if (isLoading || isNil(configuration)) {
    return <ConfigurationsSkeleton />;
  }

  return <ConfigurationsContent configuration={configuration} />;
};

const ConfigurationsContent = ({
  configuration,
}: ConfigurationsContentProps) => {
  const queryClient = useQueryClient();

  const form = useForm<PlatformConfigurationSettings>({
    values: toFormValues(configuration),
    resetOptions: { keepDirtyValues: true },
    resolver: zodResolver(PlatformConfigurationSettings),
    mode: 'onChange',
  });

  const willReload = (saved: PlatformConfiguration) =>
    form.formState.defaultValues?.isProductTelemetryEnabled !==
    saved.isProductTelemetryEnabled;

  const reloading = useRef(false);

  const { mutate: saveConfiguration, isPending } = useMutation({
    mutationFn: (values: PlatformConfigurationSettings) =>
      platformConfigurationApi.update(values),
    onSuccess: async (saved) => {
      const productAnalyticsChanged = willReload(saved);
      if (productAnalyticsChanged) {
        reloading.current = true;
      }
      form.reset(toFormValues(saved));
      await queryClient.invalidateQueries({
        queryKey: platformConfigurationHooks.queryKey,
      });
      if (productAnalyticsChanged && !leaveGuard.left()) {
        leaveGuard.reload();
        return;
      }
      leaveGuard.leaveIfWaiting();
    },
    onError: (error) => {
      if (leaveGuard.left()) {
        internalErrorToast({ error, title: t("Couldn't save changes") });
        return;
      }
      form.setError('root.serverError', {
        type: 'manual',
        message: apiErrors.userFacingMessage(error, internalErrorMessage()),
      });
    },
    meta: {
      success: (_: never, saved: PlatformConfiguration) => ({
        verb: 'saved',
        name:
          willReload(saved) && !leaveGuard.left() ? '' : t('Configurations'),
      }),
    },
  });

  const leaveGuard = useSaveBarGuard({
    dirty: form.formState.isDirty,
    saving: isPending,
    standDown: reloading,
  });

  return (
    <Form {...form}>
      <form
        className="flex flex-1 flex-col"
        onSubmit={form.handleSubmit((values) => saveConfiguration(values))}
      >
        <AdminPage
          width="content"
          footer={
            <SaveBar
              width="content"
              dirty={form.formState.isDirty}
              saving={isPending}
              error={form.formState.errors.root?.serverError?.message}
              leaveGuard={leaveGuard}
              onDiscard={() =>
                form.reset(undefined, { keepDirtyValues: false })
              }
            />
          }
        >
          <ConfigurationsHeader />
          <TelemetrySection control={form.control} disabled={isPending} />
        </AdminPage>
      </form>
    </Form>
  );
};

const ConfigurationsHeader = () => (
  <AdminPageHeader
    title={t('Configurations')}
    resources={adminPageResources.configurations}
  />
);

const ConfigurationsSkeleton = () => {
  return (
    <div className="flex flex-1 flex-col">
      <AdminPage width="content">
        <ConfigurationsHeader />
        <SettingsPanel
          title={t('Telemetry')}
          description={t(
            'Help us improve Activepieces. We never receive what your flows do, the data they process, or anything inside your connections and API keys.',
          )}
          flush
        >
          {[0, 1].map((row) => (
            <SettingsRow
              key={row}
              icon={<Skeleton className="size-4" />}
              title={<Skeleton className="h-4 w-32" />}
              description={<Skeleton className="h-4 w-full" />}
            >
              <Skeleton className="h-5 w-9 rounded-full" />
            </SettingsRow>
          ))}
        </SettingsPanel>
      </AdminPage>
    </div>
  );
};

const toFormValues = (
  configuration: PlatformConfiguration,
): PlatformConfigurationSettings => ({
  isProductTelemetryEnabled: configuration.isProductTelemetryEnabled,
  isInfraSetupTelemetryEnabled: configuration.isInfraSetupTelemetryEnabled,
  maxBarrierSignals: configuration.maxBarrierSignals,
});

type ConfigurationsContentProps = {
  configuration: PlatformConfiguration;
};
