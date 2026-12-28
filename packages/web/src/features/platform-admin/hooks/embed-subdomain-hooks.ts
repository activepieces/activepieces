import {
  ApEdition,
  ApFlagId,
  EmbedSubdomain,
  EmbedSubdomainStatus,
  GenerateEmbedSubdomainRequest,
} from '@activepieces/shared';
import {
  MutationMeta,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { flagsHooks } from '@/hooks/flags-hooks';

import { embedSubdomainApi } from '../api/embed-subdomain-api';

export const embedSubdomainKeys = {
  current: ['embed-subdomain'] as const,
};

export const embedSubdomainQueries = {
  useEmbedSubdomain: () => {
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    return useQuery<EmbedSubdomain | null>({
      queryKey: embedSubdomainKeys.current,
      queryFn: () => embedSubdomainApi.get(),
      enabled: edition === ApEdition.CLOUD,
      refetchInterval: (query) => {
        const data = query.state.data;
        if (data?.status === EmbedSubdomainStatus.PENDING_VERIFICATION) {
          return 10000;
        }
        return false;
      },
    });
  },
  useCurrentEmbedSubdomain: () => {
    const {
      data,
      isLoading,
      isLoadingError,
      isRefetchError,
      dataUpdatedAt,
      refetch,
    } = embedSubdomainQueries.useEmbedSubdomain();
    return {
      subdomain: data ?? undefined,
      isLoading,
      isLoadingError,
      isRefetchError,
      dataUpdatedAt,
      refetch,
    };
  },
};

export const embedSubdomainMutations = {
  useUpsert: ({
    onError,
    meta,
  }: {
    onError?: (error: Error) => void;
    meta?: MutationMeta;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: GenerateEmbedSubdomainRequest) =>
        embedSubdomainApi.upsert(request),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: embedSubdomainKeys.current,
        });
      },
      onError,
      meta: {
        ...meta,
        success: (_: unknown, saved: EmbedSubdomain) => ({
          verb: 'saved',
          name: saved.hostname,
        }),
      },
    });
  },
  useRemove: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: () => embedSubdomainApi.remove(),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: embedSubdomainKeys.current,
        });
        queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey });
      },
    });
  },
};
