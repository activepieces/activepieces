import { ApEdition, ApFlagId, UpgradeBannerState } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { flagsHooks } from '@/hooks/flags-hooks';

import { upgradeBannerApi } from '../api/upgrade-banner-api';
import { upgradeBannerUtils } from '../lib/upgrade-banner-utils';

export const upgradeBannerKeys = {
  all: ['upgrade-banner'] as const,
};

export const upgradeBannerQueries = {
  useBannerState: () => {
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    return useQuery<UpgradeBannerState>({
      queryKey: upgradeBannerKeys.all,
      queryFn: () => upgradeBannerApi.get(),
      enabled: upgradeBannerUtils.isEnabled({ edition }),
      staleTime: STALE_TIME_MS,
      retry: false,
    });
  },
};

export const upgradeBannerMutations = {
  useDismiss: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ tag }: { tag: string }) =>
        upgradeBannerApi.dismiss({ tag }),
      onMutate: async ({ tag }) => {
        await queryClient.cancelQueries({ queryKey: upgradeBannerKeys.all });
        const previous = queryClient.getQueryData<UpgradeBannerState>(
          upgradeBannerKeys.all,
        );
        queryClient.setQueryData<UpgradeBannerState>(
          upgradeBannerKeys.all,
          (state) => state && { ...state, dismissedTag: tag, show: false },
        );
        return { previous };
      },
      onError: (_error, _variables, context) => {
        queryClient.setQueryData(upgradeBannerKeys.all, context?.previous);
      },
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: upgradeBannerKeys.all }),
    });
  },
};

const STALE_TIME_MS = 5 * 60 * 1000;
