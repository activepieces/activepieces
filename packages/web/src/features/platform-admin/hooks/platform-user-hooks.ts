import { isNil, Permission, SeekPage } from '@activepieces/core-utils';
import {
  INVITATION_EXPIRY_SECONDS,
  InvitationType,
  PlatformUserListItem,
  PlatformUserListStatus,
  UpdateUserRequestBody,
  User,
  UserInvitation,
  UserStatus,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';

import { platformUserApi } from '@/api/platform-user-api';
import { userInvitationApi } from '@/features/members/api/user-invitation';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';

export const platformUserKeys = {
  users: ['users'] as const,
  allUsers: ['users', 'all'] as const,
  invitations: ['platform-invitations'] as const,
  invitesReservingSeats: ['platform-invitations', 'reserving-seats'] as const,
};

export const platformUserHooks = {
  useCanListUsers,
  useUsers: () => {
    const canListUsers = useCanListUsers();
    return useQuery<SeekPage<UserWithMetaInformation>, Error>({
      queryKey: platformUserKeys.users,
      queryFn: async () => {
        const results = await platformUserApi.list({
          limit: 2000,
        });
        return results;
      },
      enabled: canListUsers,
    });
  },
  useUsersWithInvitationsPage: ({
    statuses,
    cursor,
    limit,
  }: {
    statuses: PlatformUserListStatus[];
    cursor: string | undefined;
    limit: number;
  }) => {
    const canListUsers = useCanListUsers();
    return useQuery<SeekPage<PlatformUserListItem>, Error>({
      queryKey: [
        ...platformUserKeys.users,
        'with-invitations',
        statuses,
        cursor,
        limit,
      ],
      queryFn: () =>
        platformUserApi.listWithInvitations({
          cursor,
          limit,
          status: statuses.length > 0 ? statuses : undefined,
        }),
      placeholderData: keepPreviousData,
      enabled: canListUsers,
    });
  },
  useAllUsers: () => {
    const canListUsers = useCanListUsers();
    return useQuery({
      queryKey: platformUserKeys.allUsers,
      queryFn: () =>
        fetchAllPages({
          fetchPage: (cursor) =>
            platformUserApi.list({ cursor, limit: PAGE_SIZE }),
        }),
      enabled: canListUsers,
    });
  },
  usePlatformInvitations: ({ enabled = true }: { enabled?: boolean } = {}) => {
    return useQuery({
      queryFn: () => {
        return userInvitationApi.listAll({
          type: InvitationType.PLATFORM,
          limit: 100,
          projectId: null,
        });
      },
      queryKey: platformUserKeys.invitations,
      staleTime: 0,
      enabled,
    });
  },
  useInvitesReservingSeats: () => {
    return useQuery({
      queryFn: async () => {
        const [platformInvitations, projectInvitations] = await Promise.all([
          userInvitationApi.listAll({
            type: InvitationType.PLATFORM,
            projectId: null,
            limit: PAGE_SIZE,
          }),
          userInvitationApi.listAll({
            type: InvitationType.PROJECT,
            projectId: null,
            limit: PAGE_SIZE,
          }),
        ]);
        return [...platformInvitations, ...projectInvitations].filter(
          isUnexpired,
        );
      },
      queryKey: platformUserKeys.invitesReservingSeats,
      staleTime: 0,
    });
  },
};

export const platformUserMutations = {
  useDeleteUser: ({ onSuccess }: { onSuccess: () => void }) => {
    return useMutation({
      mutationKey: ['delete-user'],
      mutationFn: async ({ id }: UserRef) => {
        await platformUserApi.delete(id);
      },
      onSuccess,
      meta: {
        inlineError: true,
        success: ({ email }: UserRef) => ({ verb: 'deleted', name: email }),
      },
    });
  },
  useDeleteInvitation: ({ onSuccess }: { onSuccess: () => void }) => {
    return useMutation({
      mutationKey: ['delete-invitation'],
      mutationFn: async ({ id }: UserRef) => {
        await userInvitationApi.delete(id);
      },
      onSuccess,
      meta: {
        inlineError: true,
        success: ({ email }: UserRef) => ({
          verb: 'revoked',
          name: t('Invitation for {email}', { email }),
        }),
      },
    });
  },
  useUpdateUserStatus: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError?: (error: Error) => void;
  }) => {
    return useMutation({
      mutationFn: async ({ id, status }: UserRef & { status: UserStatus }) => {
        await platformUserApi.update(id, { status });
      },
      onSuccess,
      onError,
      meta: {
        success: ({ email, status }: UserRef & { status: UserStatus }) => ({
          verb: status === UserStatus.ACTIVE ? 'activated' : 'deactivated',
          name: email,
        }),
      },
    });
  },
  useUpdateUser: ({
    userId,
    onSuccess,
  }: {
    userId: string;
    onSuccess: (user: User) => void;
  }) => {
    return useMutation<User, Error, UpdateUserRequestBody>({
      mutationKey: ['update-user'],
      mutationFn: (request) => platformUserApi.update(userId, request),
      onSuccess,
    });
  },
};

function useCanListUsers(): boolean {
  const { data: currentUser } = userHooks.useCurrentUser();
  const { checkAccess, isFetchingProjectRole } = useAuthorization();
  const hasInvitePermission = checkAccess(Permission.WRITE_INVITATION);
  return !isNil(currentUser) && hasInvitePermission && !isFetchingProjectRole;
}

function isUnexpired(invitation: UserInvitation): boolean {
  return (
    Date.parse(invitation.updated) >
    Date.now() - INVITATION_EXPIRY_SECONDS * 1000
  );
}

async function fetchAllPages<T>({
  fetchPage,
  cursor,
}: FetchAllPagesParams<T>): Promise<T[]> {
  const page = await fetchPage(cursor);
  if (isNil(page.next)) {
    return page.data;
  }
  return [
    ...page.data,
    ...(await fetchAllPages({ fetchPage, cursor: page.next })),
  ];
}

const PAGE_SIZE = 2000;

type UserRef = { id: string; email: string };

type FetchAllPagesParams<T> = {
  fetchPage: (cursor: string | undefined) => Promise<SeekPage<T>>;
  cursor?: string;
};
