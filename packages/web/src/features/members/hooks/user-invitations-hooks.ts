import { isNil } from '@activepieces/core-utils';
import {
  InvitationType,
  UserInvitation,
  UserInvitationPreview,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import {
  AcceptInvitationRequest,
  userInvitationApi,
} from '../api/user-invitation';

const userInvitationsQueryKey = 'user-invitations';

export const userInvitationsHooks = {
  useInvitationPreview: (token: string) => {
    return useQuery<UserInvitationPreview>({
      queryKey: [userInvitationsQueryKey, 'preview', token],
      queryFn: () => userInvitationApi.preview(token),
      enabled: token.length > 0,
      retry: false,
    });
  },
  useInvitations: ({ projectId }: { projectId: string | null }) => {
    const query = useQuery<UserInvitation[]>({
      queryFn: () => {
        if (isNil(projectId)) {
          return [];
        }
        return userInvitationApi
          .list({
            type: InvitationType.PROJECT,
            projectId,
            cursor: undefined,
            limit: 100,
          })
          .then((res) => res.data);
      },
      queryKey: [userInvitationsQueryKey, 'project', projectId],
      staleTime: 0,
    });
    return {
      invitations: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      refetch: query.refetch,
    };
  },
  useProjectPlatformInvitations: ({
    projectId,
  }: {
    projectId: string | null;
  }) => {
    return useQuery<UserInvitation[]>({
      queryFn: () => {
        return userInvitationApi.listAll({
          type: InvitationType.PLATFORM,
          projectId,
          limit: 100,
        });
      },
      queryKey: [userInvitationsQueryKey, 'platform', projectId],
      enabled: !isNil(projectId),
      staleTime: 0,
    });
  },
};

export const userInvitationMutations = {
  useAcceptInvitation: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (registered: boolean) => void;
    onError: (error: unknown) => void;
  }) => {
    return useMutation({
      mutationFn: async (request: AcceptInvitationRequest) => {
        const { registered } = await userInvitationApi.accept(request);
        return registered;
      },
      onSuccess,
      onError,
    });
  },
};
