import {
  ConnectSecretManagerRequest,
  SecretManagerConnectionWithStatus,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';

import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { secretManagersApi } from '../api/secret-managers-api';

export const secretManagersHooks = {
  useListSecretManagerConnections: ({
    connectedOnly,
    listForPlatform,
  }: {
    connectedOnly?: boolean;
    listForPlatform?: boolean;
  } = {}) => {
    const { platform } = platformHooks.useCurrentPlatform();
    const projectId = listForPlatform
      ? undefined
      : authenticationSession.getProjectId()!;
    return useQuery<SecretManagerConnectionWithStatus[]>({
      queryKey: ['secret-managers', projectId],
      queryFn: async () => {
        const result = await secretManagersApi.list({ projectId });
        if (connectedOnly) {
          return result.data.filter(
            (connection) => connection.connection?.connected,
          );
        }
        return result.data;
      },
      enabled: platform.plan.secretManagersEnabled,
    });
  },
  useCreateSecretManagerConnection: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (error: Error) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation<
      SecretManagerConnectionWithStatus,
      Error,
      ConnectSecretManagerRequest
    >({
      mutationFn: secretManagersApi.create,
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['secret-managers'] });
        onSuccess();
      },
      onError,
      meta: {
        success: (_: unknown, created: SecretManagerConnectionWithStatus) => ({
          verb: 'added',
          name: created.name,
        }),
      },
    });
  },
  useUpdateSecretManagerConnection: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (error: Error) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation<
      SecretManagerConnectionWithStatus,
      Error,
      { id: string; config: ConnectSecretManagerRequest }
    >({
      mutationFn: ({ id, config }) => secretManagersApi.update(id, config),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['secret-managers'] });
        onSuccess();
      },
      onError,
      meta: {
        success: (_: unknown, updated: SecretManagerConnectionWithStatus) => ({
          verb: 'updated',
          name: updated.name,
        }),
      },
    });
  },
  useDeleteSecretManagerConnection: () => {
    const queryClient = useQueryClient();
    return useMutation<void, Error, { id: string; name: string }>({
      mutationFn: ({ id }) => secretManagersApi.delete(id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['secret-managers'] });
      },
      meta: {
        inlineError: true,
        success: ({ name }: { name: string }) => ({ verb: 'deleted', name }),
      },
    });
  },
  useClearCache: () => {
    const queryClient = useQueryClient();
    return useMutation<void, Error, string | undefined>({
      mutationFn: (connectionId) => secretManagersApi.clearCache(connectionId),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['secret-managers'] });
      },
      meta: { success: { verb: 'cleared', name: t('Cache') } },
    });
  },
};
