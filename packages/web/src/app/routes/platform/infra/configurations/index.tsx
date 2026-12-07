import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  PlatformConfiguration,
  PlatformConfigurationSettings,
  PlatformSettingKey,
  PlatformSettingView,
  PlatformSettingsUpdate,
  SMTP_CONNECTION_SETTING_KEYS,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router-dom';
import { toast } from 'sonner';

import { platformConfigurationApi } from '@/api/platform-configuration-api';
import {
  AdminPage,
  AdminPageHeader,
  SaveBar,
  SettingsPanel,
  SettingsRow,
  adminPageResources,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Form } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/skeleton';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformConfigurationHooks } from '@/hooks/platform-configuration-hooks';
import { api } from '@/lib/api';

import { settingsFormUtils, SettingsFormValues } from './settings-form';
import { SettingsSections } from './settings-sections';
import { TelemetrySection } from './telemetry-section';

export const ConfigurationsPage = () => {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const {
    data: configuration,
    isLoading,
    isError,
    refetch,
  } = platformConfigurationHooks.useCurrentPlatformConfiguration({
    refetchOnMount: 'always',
    meta: { loadSubsetOptions: {} },
  });

  const {
    data: settingsResponse,
    isLoading: isSettingsLoading,
    isError: isSettingsError,
    refetch: refetchSettings,
  } = platformConfigurationHooks.useSettings();

  if (edition === ApEdition.CLOUD) {
    return <Navigate to="/platform/workers" replace />;
  }

  if (isError && isNil(configuration)) {
    return (
      <AdminPage width="content">
        <ConfigurationsHeader />
        <DataFetchErrorState entity={t('configurations')} onRetry={refetch} />
      </AdminPage>
    );
  }

  if (isLoading || isSettingsLoading || isNil(configuration)) {
    return <ConfigurationsSkeleton />;
  }

  return (
    <ConfigurationsContent
      key={isNil(settingsResponse) ? 'settings-missing' : 'settings-loaded'}
      configuration={configuration}
      settings={settingsResponse?.settings ?? []}
      settingsError={isSettingsError && isNil(settingsResponse)}
      onRetrySettings={refetchSettings}
    />
  );
};

const ConfigurationsContent = ({
  configuration,
  settings,
  settingsError,
  onRetrySettings,
}: ConfigurationsContentProps) => {
  const queryClient = useQueryClient();

  const form = useForm<PlatformConfigurationSettings>({
    defaultValues: toFormValues(configuration),
    resolver: zodResolver(PlatformConfigurationSettings),
    mode: 'onChange',
  });

  const settingsForm = useForm<SettingsFormValues>({
    defaultValues: settingsFormUtils.toFormValues(settings),
    mode: 'onChange',
  });
  const { dirtyFields: settingsDirtyFields } = settingsForm.formState;
  const settingsDirtyKeys = PlatformSettingKey.options.filter(
    (key) => settingsDirtyFields[key] === true,
  );

  const { mutate: saveConfiguration, isPending } = useMutation({
    mutationFn: ({ values, settingsUpdate }: SaveParams) =>
      platformConfigurationApi.update({
        ...values,
        ...(Object.keys(settingsUpdate).length > 0
          ? { settings: settingsUpdate }
          : {}),
      }),
    onSuccess: async (saved) => {
      const productAnalyticsChanged =
        form.formState.defaultValues?.isProductTelemetryEnabled !==
        saved.isProductTelemetryEnabled;
      form.reset(toFormValues(saved));
      const freshSettings = await queryClient.fetchQuery({
        queryKey: platformConfigurationHooks.settingsQueryKey,
        queryFn: platformConfigurationApi.listSettings,
        staleTime: 0,
      });
      settingsForm.reset(
        settingsFormUtils.toFormValues(freshSettings.settings),
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: platformConfigurationHooks.queryKey,
        }),
        queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey }),
      ]);
      if (productAnalyticsChanged) {
        window.location.reload();
        return;
      }
      toast.success(t('Your changes have been saved.'), { duration: 3000 });
    },
    onError: (error) => {
      toast.error(
        api.serverErrorMessage(error) ??
          t('Failed to save changes. Please try again.'),
      );
    },
  });

  const handleSubmit = (values: PlatformConfigurationSettings) => {
    const result = settingsFormUtils.buildUpdate({
      views: settings,
      values: settingsForm.getValues(),
      dirtyKeys: settingsDirtyKeys,
    });
    if (!result.success) {
      result.errors.forEach(({ key, message }) =>
        settingsForm.setError(key, { type: 'manual', message }),
      );
      return;
    }
    const missingKeys = settingsFormUtils.missingConnectionKeys({
      views: settings,
      update: result.update,
    });
    if (missingKeys.length > 0) {
      missingKeys.forEach((key) =>
        settingsForm.setError(key, {
          type: 'manual',
          message: 'smtpConnectionSavedTogether',
        }),
      );
      return;
    }
    saveConfiguration({ values, settingsUpdate: result.update });
  };

  const handleReset = (view: PlatformSettingView) => {
    const keys = SMTP_CONNECTION_SETTING_KEYS.includes(view.key)
      ? SMTP_CONNECTION_SETTING_KEYS
      : [view.key];
    keys.forEach((key) =>
      settingsForm.setValue(key, null, { shouldDirty: true }),
    );
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-1 flex-col"
        onSubmit={form.handleSubmit(handleSubmit)}
      >
        <AdminPage
          width="content"
          footer={
            <SaveBar
              width="content"
              floating
              dirty={form.formState.isDirty || settingsForm.formState.isDirty}
              saving={isPending}
              onDiscard={() => {
                form.reset();
                settingsForm.reset();
              }}
            />
          }
        >
          <ConfigurationsHeader />
          <TelemetrySection control={form.control} disabled={isPending} />
          {settingsError ? (
            <DataFetchErrorState
              entity={t('settings')}
              onRetry={onRetrySettings}
            />
          ) : (
            <Form {...settingsForm}>
              <SettingsSections
                views={settings}
                control={settingsForm.control}
                onReset={handleReset}
                disabled={isPending}
              />
            </Form>
          )}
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
  settings: PlatformSettingView[];
  settingsError: boolean;
  onRetrySettings: () => unknown;
};

type SaveParams = {
  values: PlatformConfigurationSettings;
  settingsUpdate: Partial<PlatformSettingsUpdate>;
};
