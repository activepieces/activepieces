import { UpdatePlatformRequestBody } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { platformApi } from '@/api/platforms-api';
import { flagsHooks } from '@/hooks/flags-hooks';
import { MutationSuccess } from '@/lib/success-toast';

export const ssoMutations = {
  useUpdatePlatformSso: ({
    platformId,
    refetch,
    success,
  }: {
    platformId: string;
    refetch: () => Promise<void>;
    success: MutationSuccess;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async (request: UpdatePlatformRequestBody) => {
        await platformApi.update(request, platformId);
        await Promise.all([
          refetch(),
          queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey }),
        ]);
      },
      meta: { inlineError: true, success },
    });
  },
};
