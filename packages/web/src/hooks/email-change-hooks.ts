import {
  ConfirmEmailChangeRequestBody,
  RequestEmailChangeCodeRequestBody,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import { emailChangeApi } from '@/api/email-change-api';

export const emailChangeHooks = {
  useCheck: ({ email, enabled }: { email?: string; enabled: boolean }) => {
    return useQuery({
      queryKey: ['email-change-check', email ?? null],
      queryFn: () => emailChangeApi.check({ email }),
      enabled,
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    });
  },
};

export const emailChangeMutations = {
  useRequestCode: () => {
    return useMutation({
      mutationFn: (request: RequestEmailChangeCodeRequestBody) =>
        emailChangeApi.requestCode(request),
      onError: () => undefined,
    });
  },
  useConfirm: () => {
    return useMutation({
      mutationFn: (request: ConfirmEmailChangeRequestBody) =>
        emailChangeApi.confirm(request),
      onError: () => undefined,
    });
  },
};
