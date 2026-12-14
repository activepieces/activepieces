import { assertNotNullOrUndefined, SeekPage } from '@activepieces/core-utils';
import {
  ApFlagId,
  InvitationStatus,
  InvitationType,
  PlatformRole,
  ProjectMemberWithUser,
  ProjectRole,
  UserInvitation,
  UserStatus,
} from '@activepieces/shared';
import {
  InfiniteData,
  keepPreviousData,
  Query,
  QueryClient,
  useInfiniteQuery,
  UseInfiniteQueryResult,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { projectMembersApi, userInvitationApi } from '@/features/members';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { MemberRowData } from './columns';
import { hasAllPages, memberListProgress } from './member-list-progress';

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
    queryKey: [...MEMBER_PAGES_KEY(projectId), searchParam],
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
  const canListUsers = platformUserHooks.useCanListUsers();
  const platformUsers = platformUserHooks.useAllUsers();
  const queryClient = useQueryClient();

  const invitationSources: PagedSource[] = [
    { query: projectInvitations, enabled: projectId !== null },
    { query: platformInvitations, enabled: projectId !== null },
  ];
  const memberSource: PagedSource = {
    query: members,
    enabled: membersEnabled,
  };
  const invitationsShown = invitationSources.every(hasAllPages);
  const membersShown = invitationsShown && hasAllPages(memberSource);
  const progress = memberListProgress({
    sources: [...invitationSources, memberSource],
    admins: {
      needed: membersEnabled && canListUsers,
      isSuccess: platformUsers.isSuccess,
      isError: platformUsers.isError,
      isFetching: platformUsers.isFetching,
    },
  });
  const { current, waitingForAdmins, loadMoreFailed } = progress;

  const showingOldResults =
    members.isPlaceholderData ||
    projectInvitations.isPlaceholderData ||
    platformInvitations.isPlaceholderData;
  const memberRows = invitationsShown
    ? pagesOf(members).filter(
        (member) => member.user.status === UserStatus.ACTIVE,
      )
    : [];
  const memberEmails = new Set(
    memberRows.map((member) => member.user.email.toLowerCase()),
  );
  const loweredSearch = search.toLowerCase();
  const adminRows = membersShown
    ? (platformUsers.data ?? []).filter(
        (user) =>
          user.status === UserStatus.ACTIVE &&
          (user.platformRole === PlatformRole.ADMIN ||
            user.platformRole === PlatformRole.OPERATOR) &&
          !memberEmails.has(user.email.toLowerCase()) &&
          (`${user.firstName} ${user.lastName}`
            .toLowerCase()
            .includes(loweredSearch) ||
            user.email.toLowerCase().includes(loweredSearch)),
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

  const canFetchNext =
    current?.hasNextPage === true && !current.isFetching && !current.isError;
  const fetchNextPage = current?.fetchNextPage;
  const loadMore = useCallback(() => {
    if (canFetchNext) {
      fetchNextPage?.().catch(() => undefined);
    }
  }, [canFetchNext, fetchNextPage]);

  const isLoading =
    members.isLoading ||
    projectInvitations.isLoading ||
    platformInvitations.isLoading;

  return {
    rows,
    isLoading,
    isError: rows.length === 0 && loadMoreFailed,
    isSearching:
      showingOldResults &&
      (members.isFetching ||
        projectInvitations.isFetching ||
        platformInvitations.isFetching),
    hasMore: progress.hasMore,
    isLoadingMore:
      !loadMoreFailed &&
      !showingOldResults &&
      !isLoading &&
      progress.isFetchingMore,
    loadMoreFailed,
    loadMore,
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

export function useMemberListCache() {
  const queryClient = useQueryClient();
  const projectId = authenticationSession.getProjectId();
  return {
    setRole: ({
      memberId,
      role,
    }: {
      memberId: string;
      role: ProjectRole | undefined;
    }) => {
      if (!role) {
        void queryClient.invalidateQueries({
          queryKey: ['project-members', projectId],
        });
        return;
      }
      updateMemberPages({
        queryClient,
        projectId,
        update: (member) =>
          member.id === memberId
            ? { ...member, projectRole: role, projectRoleId: role.id }
            : member,
      });
      invalidateOtherMemberQueries({ queryClient, projectId });
    },
    remove: (row: MemberRowData) => {
      if (row.type === 'member') {
        updateMemberPages({
          queryClient,
          projectId,
          update: (member) => (member.id === row.id ? null : member),
        });
        invalidateOtherMemberQueries({ queryClient, projectId });
        return;
      }
      queryClient.setQueriesData<InfiniteData<SeekPage<UserInvitation>>>(
        { predicate: isInvitationPagesQuery },
        (data) => withoutItem({ data, id: row.id }),
      );
      void queryClient.invalidateQueries({
        queryKey: ['user-invitations'],
        predicate: (query) => !isInvitationPagesQuery(query),
      });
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
    queryKey: ['user-invitations', type, projectId, PAGES, search],
    queryFn: ({ pageParam }) =>
      userInvitationApi.list({
        type,
        projectId,
        cursor: pageParam,
        limit: PAGE_SIZE,
        search,
        status: InvitationStatus.PENDING,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled: projectId !== null,
    staleTime: 0,
  });
}

function updateMemberPages({
  queryClient,
  projectId,
  update,
}: {
  queryClient: QueryClient;
  projectId: string | null;
  update: (member: ProjectMemberWithUser) => ProjectMemberWithUser | null;
}) {
  queryClient.setQueriesData<InfiniteData<SeekPage<ProjectMemberWithUser>>>(
    { queryKey: MEMBER_PAGES_KEY(projectId) },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          data: page.data.flatMap((member) => update(member) ?? []),
        })),
      },
  );
}

function invalidateOtherMemberQueries({
  queryClient,
  projectId,
}: {
  queryClient: QueryClient;
  projectId: string | null;
}) {
  void queryClient.invalidateQueries({
    queryKey: ['project-members', projectId],
    predicate: (query) => query.queryKey[2] !== PAGES,
  });
}

function withoutItem<T extends { id: string }>({
  data,
  id,
}: {
  data: InfiniteData<SeekPage<T>> | undefined;
  id: string;
}) {
  return (
    data && {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        data: page.data.filter((item) => item.id !== id),
      })),
    }
  );
}

function isInvitationPagesQuery(query: Query) {
  return (
    query.queryKey[0] === 'user-invitations' && query.queryKey[3] === PAGES
  );
}

function pagesOf<T>(query: PagedQuery<T>): T[] {
  return query.data?.pages.flatMap((page) => page.data) ?? [];
}

const PAGE_SIZE = 50;
const PAGES = 'pages';
const MEMBER_PAGES_KEY = (projectId: string | null) => [
  'project-members',
  projectId,
  PAGES,
];

type PagedQuery<T> = UseInfiniteQueryResult<InfiniteData<SeekPage<T>>, Error>;

type PagedSource = {
  query: PagedQuery<ProjectMemberWithUser> | PagedQuery<UserInvitation>;
  enabled: boolean;
};
