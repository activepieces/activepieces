import { isNil } from '@activepieces/core-utils';
import { newMemberSettingsUtils, PlatformResponse } from '@activepieces/shared';
import {
  QueryClient,
  useMutation,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { platformApi } from '@/api/platforms-api';
import { internalErrorToast } from '@/components/ui/sonner';
import { authenticationSession } from '@/lib/authentication-session';

import { flagsHooks } from './flags-hooks';

export const platformHooks = {
  useDeletePlatform: () => {
    const navigate = useNavigate();
    const { platform } = platformHooks.useCurrentPlatform();
    return useMutation({
      mutationFn: async () => {
        await platformApi.deletePlatform();
      },
      onSuccess: () => {
        navigate('/sign-in');
      },
      meta: {
        inlineError: true,
        success: { verb: 'deleted', name: platform.name },
      },
    });
  },
  useCurrentPlatform: () => {
    const currentPlatformId = authenticationSession.getPlatformId();
    const query = useSuspenseQuery({
      queryKey: ['platform', currentPlatformId],
      queryFn: platformApi.getCurrentPlatform,
      staleTime: 10 * 1000,
    });
    return {
      platform: query.data,
      refetch: async () => {
        await query.refetch();
      },
      setCurrentPlatform: (
        queryClient: QueryClient,
        platform: PlatformResponse,
      ) => {
        queryClient.setQueryData(['platform', currentPlatformId], platform);
      },
    };
  },
  useNewMemberSettings: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    return {
      personalProjectsActive: newMemberSettingsUtils.personalProjectsActive({
        autoCreatePersonalProjects: platform.autoCreatePersonalProjects,
        projectRolesEnabled: platform.plan.projectRolesEnabled,
      }),
      activeDefaultProjectIds: newMemberSettingsUtils.activeDefaultProjectIds({
        defaultProjectIds: platform.defaultProjectIds,
        projectRolesEnabled: platform.plan.projectRolesEnabled,
      }),
    };
  },
  useUpdateLisenceKey: ({
    queryClient,
    messages,
  }: UseUpdateLicenseKeyParams) => {
    const currentPlatformId = authenticationSession.getPlatformId();

    return useMutation({
      mutationFn: async (tempLicenseKey: string) => {
        if (tempLicenseKey.trim() === '') return;
        await platformApi.activateLicenseKey(tempLicenseKey.trim());
      },
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: ['platform', currentPlatformId],
        });
        queryClient.invalidateQueries({
          queryKey: flagsHooks.queryKey,
        });
        queryClient.invalidateQueries({
          queryKey: ['platform-billing-subscription'],
        });
        const successMessage =
          messages?.success === undefined
            ? t('License activated successfully!')
            : messages.success;
        if (!isNil(successMessage)) {
          toast.success(successMessage);
        }
      },
      onError: (error) => {
        const errorMessage =
          messages?.error === undefined
            ? t("Couldn't activate license")
            : messages.error;
        if (!isNil(errorMessage)) {
          internalErrorToast({
            error,
            title: errorMessage,
            fallback: t('Check the license key and try again.'),
          });
        }
      },
    });
  },
};

export type UseUpdateLicenseKeyParams = {
  queryClient: QueryClient;
  messages?: {
    success?: string | null;
    error?: string | null;
  };
};
