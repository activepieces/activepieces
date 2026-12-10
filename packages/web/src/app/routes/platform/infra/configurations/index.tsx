import { isNil } from '@activepieces/core-utils';
import {
  PlatformConfiguration,
  PlatformConfigurationSettings,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';

import { platformConfigurationApi } from '@/api/platform-configuration-api';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorToast } from '@/components/ui/sonner';
import { platformConfigurationHooks } from '@/hooks/platform-configuration-hooks';

import { TelemetrySection } from './telemetry-section';

export const TelemetrySettings = () => {
  const {
    data: configuration,
    isLoading,
    isLoadingError,
    refetch,
  } = platformConfigurationHooks.useCurrentPlatformConfiguration({
    refetchOnMount: 'always',
    meta: { loadSubsetOptions: {} },
  });

  if (isLoadingError) {
    return (
      <DataFetchErrorState entity={t('telemetry settings')} onRetry={refetch} />
    );
  }

  if (isLoading || isNil(configuration)) {
    return <Skeleton className="h-40 w-full rounded-xl" />;
  }

  return <TelemetryContent configuration={configuration} />;
};

const TelemetryContent = ({ configuration }: TelemetryContentProps) => {
  const queryClient = useQueryClient();

  const { mutate: saveConfiguration, isPending } = useMutation({
    mutationFn: (values: PlatformConfigurationSettings) =>
      platformConfigurationApi.update(values),
    onSuccess: async (saved: PlatformConfiguration) => {
      await queryClient.invalidateQueries({
        queryKey: platformConfigurationHooks.queryKey,
      });
      if (
        saved.isProductTelemetryEnabled !==
        configuration.isProductTelemetryEnabled
      ) {
        window.location.reload();
      }
    },
    onError: (error) => {
      internalErrorToast({ error, title: t("Couldn't save changes") });
    },
  });

  const settings: PlatformConfigurationSettings = {
    isProductTelemetryEnabled: configuration.isProductTelemetryEnabled,
    isInfraSetupTelemetryEnabled: configuration.isInfraSetupTelemetryEnabled,
    maxBarrierSignals: configuration.maxBarrierSignals,
  };

  return (
    <TelemetrySection
      values={settings}
      disabled={isPending}
      onChange={(change) => saveConfiguration({ ...settings, ...change })}
    />
  );
};

type TelemetryContentProps = {
  configuration: PlatformConfiguration;
};
