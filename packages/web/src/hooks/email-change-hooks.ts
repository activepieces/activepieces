import {
  ConfirmEmailChangeRequestBody,
  RequestEmailChangeCodeRequestBody,
} from '@activepieces/shared';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { emailChangeApi } from '@/api/email-change-api';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';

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
  useIsConfirming: () => {
    return useIsMutating({ mutationKey: CONFIRM_MUTATION_KEY }) > 0;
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
    const queryClient = useQueryClient();
    return useMutation({
      mutationKey: CONFIRM_MUTATION_KEY,
      mutationFn: (request: ConfirmEmailChangeRequestBody) =>
        emailChangeApi.confirm(request),
      onSuccess: async (response) => {
        authenticationSession.saveResponse(response, false);
        await userHooks.invalidateCurrentUser(queryClient);
      },
      onError: () => undefined,
    });
  },
};

const CONFIRM_MUTATION_KEY = ['email-change-confirm'];
