import { isNil } from '@activepieces/core-utils';
import {
  AIProviderAuthConfig,
  AiProviderKeyStatus,
  AIProviderWithoutSensitiveData,
  CreateAIProviderRequest,
  UpdateAIProviderRequest,
} from '@activepieces/shared';
import {
  MutationMeta,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { t } from 'i18next';

import { authenticationSession } from '@/lib/authentication-session';

import { aiProviderApi } from '../api/ai-provider-api';

export const aiProviderKeys = {
  configs: ['ai-provider-configs'] as const,
  forProject: (projectId: string | null) =>
    ['ai-providers', projectId] as const,
  configModels: (configId?: string) =>
    configId === undefined
      ? (['ai-provider-config-models'] as const)
      : (['ai-provider-config-models', configId] as const),
};

export const aiProviderQueries = {
  useAiProviderConfigs: () =>
    useQuery({
      queryKey: aiProviderKeys.configs,
      queryFn: () => aiProviderApi.listConfigs(),
    }),
  useConfigModels: (configId: string | undefined) =>
    useQuery({
      queryKey: aiProviderKeys.configModels(configId),
      queryFn: () =>
        isNil(configId) ? [] : aiProviderApi.listModelsForConfig(configId),
      enabled: !isNil(configId),
    }),
  useProjectAiProviders: () => {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: aiProviderKeys.forProject(projectId),
      queryFn: () =>
        isNil(projectId) ? [] : aiProviderApi.listForProject(projectId),
      enabled: !isNil(projectId),
    });
  },
};

export const aiProviderMutations = {
  useRecheckAiProvider: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (result: { status: AiProviderKeyStatus }) => void;
    onError: (
      error: AxiosError<{ message?: string; params?: { message: string } }>,
    ) => void;
  }) => {
    return useMutation({
      mutationFn: (providerId: string) => aiProviderApi.recheck(providerId),
      onSuccess,
      onError,
    });
  },
  useRefreshAiProviderModels: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (
      error: AxiosError<{ message?: string; params?: { message: string } }>,
    ) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (providerId: string) =>
        aiProviderApi.refreshModels(providerId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: aiProviderKeys.configModels(),
        });
        onSuccess();
      },
      onError,
      meta: { success: { verb: 'refreshed', name: t('Models') } },
    });
  },
  useDeleteAiProvider: ({ onSuccess }: { onSuccess: () => void }) => {
    return useMutation({
      mutationFn: (providerId: string) => aiProviderApi.delete(providerId),
      onSuccess,
      meta: { inlineError: true },
    });
  },
  useUpdateAiProvider: ({
    onSuccess,
    onError,
    meta,
  }: {
    onSuccess: () => void;
    onError?: (
      error: AxiosError<{ message?: string; params?: { message: string } }>,
    ) => void;
    meta?: MutationMeta;
  }) => {
    return useMutation({
      mutationFn: ({
        providerId,
        request,
      }: {
        providerId: string;
        request: UpdateAIProviderRequest;
      }) => aiProviderApi.update(providerId, request),
      onSuccess,
      onError,
      meta: {
        ...meta,
        success: ({ request }: { request: UpdateAIProviderRequest }) => ({
          verb: 'saved',
          name: request.displayName,
        }),
      },
    });
  },
  useUpsertAiProvider: ({
    providerId,
    onSuccess,
    onError,
  }: UpsertAiProviderOptions) => {
    return useMutation({
      mutationFn: async (
        data: CreateAIProviderRequest,
      ): Promise<AIProviderWithoutSensitiveData | undefined> => {
        if (providerId) {
          const updateData: UpdateAIProviderRequest = {
            displayName: data.displayName,
            config: data.config,
            ...(hasAnyAuthFieldFilled(data.auth) ? { auth: data.auth } : {}),
          };
          await aiProviderApi.update(providerId, updateData);
          return undefined;
        }
        return aiProviderApi.upsert(data);
      },
      onSuccess,
      onError,
      meta: {
        success: ({ displayName }: CreateAIProviderRequest) => ({
          verb: providerId ? 'saved' : 'added',
          name: displayName,
        }),
      },
    });
  },
};

export const hasAnyAuthFieldFilled = (
  auth: AIProviderAuthConfig | undefined,
): boolean => {
  if (!auth) {
    return false;
  }
  return Object.values(auth).some(
    (value) => typeof value === 'string' && value.length > 0,
  );
};

type UpsertAiProviderOptions = {
  providerId?: string;
  onSuccess: (created?: AIProviderWithoutSensitiveData) => void;
  onError: (
    error: AxiosError<{ message?: string; params?: { message: string } }>,
  ) => void;
};
