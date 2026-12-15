import {
  SamlSsoProviderSetup,
  SsoProviderProtocol,
  SsoProviderStatus,
  SsoProviderSummary,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { ssoProviderApi } from '../api/sso-provider-api';

export const ssoProviderQueries = {
  useSamlProvider: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      queryKey: ssoProviderKeys.all,
      queryFn: () => ssoProviderApi.list(),
      enabled: platform.plan.ssoEnabled,
      select: (providers): SsoProviderSummary | null =>
        providers.find(
          (provider) => provider.status !== SsoProviderStatus.DRAFT,
        ) ?? null,
    });
  },
};

export const ssoProviderMutations = {
  useSetSamlStatus: ({
    refetchPlatform,
    onSuccess,
    onError,
  }: SsoProviderMutationParams) => {
    const refreshAll = useRefreshAll({ refetchPlatform });
    return useMutation({
      mutationFn: ({ id, status }: SetStatusParams) =>
        ssoProviderApi.update({ id, request: { status } }),
      onSuccess: async () => {
        await refreshAll();
        onSuccess?.();
      },
      onError: async (error) => {
        onError?.(error);
        await refreshAll();
      },
    });
  },
  useSaveSamlSetup: ({
    refetchPlatform,
    onSuccess,
    onError,
  }: SsoProviderMutationParams) => {
    const refreshAll = useRefreshAll({ refetchPlatform });
    return useMutation({
      mutationFn: ({ id, config }: SaveSetupParams) =>
        id
          ? ssoProviderApi.update({ id, request: { config } })
          : ssoProviderApi.create({
              protocol: SsoProviderProtocol.SAML,
              config,
            }),
      onSuccess: async () => {
        await refreshAll();
        onSuccess?.();
      },
      onError,
    });
  },
  useRemoveSamlSetup: ({
    refetchPlatform,
    onSuccess,
    onError,
  }: SsoProviderMutationParams) => {
    const refreshAll = useRefreshAll({ refetchPlatform });
    return useMutation({
      mutationFn: (id: string) => ssoProviderApi.remove({ id }),
      onSuccess: async () => {
        await refreshAll();
        onSuccess?.();
      },
      onError,
      meta: { inlineError: true },
    });
  },
};

function useRefreshAll({
  refetchPlatform,
}: {
  refetchPlatform: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      refetchPlatform(),
      queryClient.invalidateQueries({ queryKey: ssoProviderKeys.all }),
      queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey }),
    ]);
}

type SsoProviderMutationParams = {
  refetchPlatform: () => Promise<void>;
  onSuccess?: () => void;
  onError?: (error: Error) => void;
};

type SetStatusParams = {
  id: string;
  status: SsoProviderStatus.ENABLED | SsoProviderStatus.DISABLED;
};

type SaveSetupParams = {
  id: string | null;
  config: SamlSsoProviderSetup;
};

export const ssoProviderKeys = {
  all: ['sso-providers'] as const,
};
