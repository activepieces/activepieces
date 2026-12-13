import { assertNotNullOrUndefined, SeekPage } from '@activepieces/core-utils';
import {
  ApFlagId,
  InvitationType,
  PlatformRole,
  ProjectMemberWithUser,
  UserInvitation,
  UserStatus,
} from '@activepieces/shared';
import {
  InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  UseInfiniteQueryResult,
  useQueryClient,
} from '@tanstack/react-query';

import { projectMembersApi, userInvitationApi } from '@/features/members';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { MemberRowData } from './columns';

export function useMemberRows({ search }: { search: string }) {
  const projectId = authenticationSession.getProjectId();
  const { data: showProjectMembers } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );
  const { platform } = platformHooks.useCurrentPlatform();
  const searchParam = search.length > 0 ? search : undefined;

  const membersEnabled =
    !!showProjectMembers && platform.plan.projectRolesEnabled;
  const members = useInfiniteQuery({
    queryKey: ['project-members', projectId, 'pages', searchParam],
    queryFn: ({ pageParam }) => {
      assertNotNullOrUndefined(projectId, 'Project ID is null');
      return projectMembersApi.list({
        projectId,
        cursor: pageParam,
        limit: PAGE_SIZE,
        search: searchParam,
      });
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled: membersEnabled,
  });
  const projectInvitations = useInvitationPages({
    projectId,
    type: InvitationType.PROJECT,
    search: searchParam,
  });
  const platformInvitations = useInvitationPages({
    projectId,
    type: InvitationType.PLATFORM,
    search: searchParam,
  });
  const membersDone = isDone({ query: members, enabled: membersEnabled });
  const platformUsers = platformUserHooks.useAllUsers();
  const queryClient = useQueryClient();

  const showingOldResults =
    members.isPlaceholderData ||
    projectInvitations.isPlaceholderData ||
    platformInvitations.isPlaceholderData;
  const memberRows = pagesOf(members).filter(
    (member) => member.user.status === UserStatus.ACTIVE,
  );
  const memberEmails = new Set(
    memberRows.map((member) => member.user.email.toLowerCase()),
  );
  const loweredSearch = search.toLowerCase();
  const adminRows = membersDone
    ? (platformUsers.data ?? []).filter(
        (user) =>
          user.status === UserStatus.ACTIVE &&
          (user.platformRole === PlatformRole.ADMIN ||
            user.platformRole === PlatformRole.OPERATOR) &&
          !memberEmails.has(user.email.toLowerCase()) &&
          `${user.firstName} ${user.lastName} ${user.email}`
            .toLowerCase()
            .includes(loweredSearch),
      )
    : [];

  const rows: MemberRowData[] = [
    ...[...pagesOf(projectInvitations), ...pagesOf(platformInvitations)].map(
      (data) => ({ id: data.id, type: 'invitation' as const, data }),
    ),
    ...memberRows.map((data) => ({
      id: data.id,
      type: 'member' as const,
      data,
    })),
    ...adminRows.map((data) => ({
      id: data.id,
      type: 'platform-admin-operator' as const,
      data,
    })),
  ];

  const current = [
    { query: projectInvitations, enabled: projectId !== null },
    { query: platformInvitations, enabled: projectId !== null },
    { query: members, enabled: membersEnabled },
  ].find((source) => !isDone(source))?.query;
  const waitingForAdmins =
    current === undefined && membersEnabled && !platformUsers.isSuccess;
  const isLoading =
    members.isLoading ||
    projectInvitations.isLoading ||
    platformInvitations.isLoading;
  const loadMoreFailed =
    current?.isError === true || (waitingForAdmins && platformUsers.isError);

  return {
    rows,
    isLoading,
    isError: rows.length === 0 && loadMoreFailed,
    hasMore: current !== undefined || waitingForAdmins,
    isLoadingMore:
      !loadMoreFailed &&
      !showingOldResults &&
      !isLoading &&
      (current?.isFetching === true ||
        (waitingForAdmins && platformUsers.isFetching)),
    loadMoreFailed,
    loadMore: () => {
      if (current?.hasNextPage && !current.isFetching && !current.isError) {
        current.fetchNextPage().catch(() => undefined);
      }
    },
    retry: () => {
      if (waitingForAdmins) {
        platformUsers.refetch().catch(() => undefined);
        return;
      }
      if (current?.isFetchNextPageError) {
        current.fetchNextPage().catch(() => undefined);
        return;
      }
      current?.refetch().catch(() => undefined);
    },
    refetch: () => {
      void queryClient.invalidateQueries({
        queryKey: ['project-members', projectId],
      });
      void queryClient.invalidateQueries({ queryKey: ['user-invitations'] });
    },
  };
}

function useInvitationPages({
  projectId,
  type,
  search,
}: {
  projectId: string | null;
  type: InvitationType;
  search: string | undefined;
}) {
  return useInfiniteQuery({
    queryKey: ['user-invitations', type, projectId, 'pages', search],
    queryFn: ({ pageParam }) =>
      userInvitationApi.list({
        type,
        projectId,
        cursor: pageParam,
        limit: PAGE_SIZE,
        search,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled: projectId !== null,
    staleTime: 0,
  });
}

function isDone({
  query,
  enabled,
}: {
  query: PagedQuery<ProjectMemberWithUser> | PagedQuery<UserInvitation>;
  enabled: boolean;
}) {
  return (
    !enabled ||
    (query.isSuccess && !query.isPlaceholderData && !query.hasNextPage)
  );
}

function pagesOf<T>(query: PagedQuery<T>): T[] {
  return query.data?.pages.flatMap((page) => page.data) ?? [];
}

const PAGE_SIZE = 50;

type PagedQuery<T> = UseInfiniteQueryResult<InfiniteData<SeekPage<T>>, Error>;
