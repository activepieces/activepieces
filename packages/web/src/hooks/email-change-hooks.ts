import {
  ConfirmEmailChangeRequestBody,
  RequestEmailChangeCodeRequestBody,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import { emailChangeApi } from '@/api/email-change-api';

export const emailChangeHooks = {
  useCheck: ({ enabled }: { enabled: boolean }) => {
    return useQuery({
      queryKey: ['email-change-check'],
      queryFn: () => emailChangeApi.check(),
      enabled,
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    });
  },
  useCheckAddress: ({
    email,
    enabled,
  }: {
    email: string;
    enabled: boolean;
  }) => {
    return useQuery({
      queryKey: ['email-change-check-address', email],
      queryFn: () => emailChangeApi.checkAddress({ email }),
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
