import {
  ApEdition,
  ApFlagId,
  CreateAiToolConfigRequest,
  UpdateAiToolConfigRequest,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AxiosError } from 'axios';

import { flagsHooks } from '@/hooks/flags-hooks';
import { MutationSuccess } from '@/lib/success-toast';

import { aiToolConfigApi } from '../api/ai-tool-config-api';

export const aiToolConfigKeys = {
  all: ['ai-tool-configs'] as const,
};

export const aiToolConfigQueries = {
  useAiToolConfigs: () => {
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    return useQuery({
      queryKey: aiToolConfigKeys.all,
      queryFn: () => aiToolConfigApi.list(),
      enabled: edition !== ApEdition.COMMUNITY,
    });
  },
};

export const aiToolConfigMutations = {
  useUpsertAiToolConfig: ({ onSuccess, onError, success }: MutationOptions) =>
    useMutation({
      mutationFn: (request: CreateAiToolConfigRequest) =>
        aiToolConfigApi.upsert(request),
      onSuccess,
      onError,
      meta: { success },
    }),
  useUpdateAiToolConfig: ({ onSuccess, onError, success }: MutationOptions) =>
    useMutation({
      mutationFn: ({
        id,
        request,
      }: {
        id: string;
        request: UpdateAiToolConfigRequest;
      }) => aiToolConfigApi.update(id, request),
      onSuccess,
      onError,
      meta: { success },
    }),
  useDeleteAiToolConfig: ({ onSuccess }: { onSuccess: () => void }) =>
    useMutation({
      mutationFn: (id: string) => aiToolConfigApi.delete(id),
      onSuccess,
      meta: { inlineError: true },
    }),
};

type MutationOptions = {
  onSuccess: () => void;
  success?: MutationSuccess;
  onError: (
    error: AxiosError<{ message?: string; params?: { message: string } }>,
  ) => void;
};
