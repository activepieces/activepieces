import {
  CreateAiToolConfigRequest,
  UpdateAiToolConfigRequest,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AxiosError } from 'axios';

import { MutationSuccess } from '@/lib/success-toast';

import { aiToolConfigApi } from '../api/ai-tool-config-api';

export const aiToolConfigKeys = {
  all: ['ai-tool-configs'] as const,
};

export const aiToolConfigQueries = {
  useAiToolConfigs: () =>
    useQuery({
      queryKey: aiToolConfigKeys.all,
      queryFn: () => aiToolConfigApi.listWithSaved(),
    }),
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
};

type MutationOptions = {
  onSuccess: () => void;
  success?: MutationSuccess;
  onError: (
    error: AxiosError<{ message?: string; params?: { message: string } }>,
  ) => void;
};
