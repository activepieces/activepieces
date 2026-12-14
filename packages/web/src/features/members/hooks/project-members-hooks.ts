import { assertNotNullOrUndefined } from '@activepieces/core-utils';
import { ProjectMemberWithUser, ApFlagId } from '@activepieces/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useDebounce } from 'use-debounce';

import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { useLoadMoreSentinel } from '@/hooks/use-load-more-sentinel';
import { authenticationSession } from '@/lib/authentication-session';

import { projectMembersApi } from '../api/project-members-api';

export const projectMembersHooks = {
  useProjectMembers: () => {
    const { data } = flagsHooks.useFlag<boolean>(ApFlagId.SHOW_PROJECT_MEMBERS);
    const { platform } = platformHooks.useCurrentPlatform();
    const query = useQuery<ProjectMemberWithUser[]>({
      queryKey: ['project-members', authenticationSession.getProjectId()],
      queryFn: async () => {
        const projectId = authenticationSession.getProjectId();
        assertNotNullOrUndefined(projectId, 'Project ID is null');
        const res = await projectMembersApi.list({
          projectId: projectId,
          projectRoleId: undefined,
          cursor: undefined,
          limit: 100,
        });
        return res.data;
      },
      enabled: !!data && platform.plan.projectRolesEnabled,
    });
    return {
      projectMembers: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      refetch: query.refetch,
    };
  },
  useMemberPages: ({ search }: { search: string | undefined }) => {
    const projectId = authenticationSession.getProjectId();
    const enabled = useMemberListEnabled();
    return useInfiniteQuery({
      queryKey: [...MEMBER_PAGES_KEY(projectId), search],
      queryFn: ({ pageParam }) => {
        assertNotNullOrUndefined(projectId, 'Project ID is null');
        return projectMembersApi.list({
          projectId,
          cursor: pageParam,
          limit: MEMBER_PAGE_SIZE,
          search,
        });
      },
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      placeholderData: keepPreviousData,
      enabled,
    });
  },
  useMemberPicker: () => {
    const [search, setSearch] = useState('');
    const [debouncedSearch] = useDebounce(
      search.trim(),
      MEMBER_SEARCH_DEBOUNCE_MS,
    );
    const query = projectMembersHooks.useMemberPages({
      search: debouncedSearch.length > 0 ? debouncedSearch : undefined,
    });
    const isEnabled = useMemberListEnabled();
    const { hasNextPage, isFetching, isError, fetchNextPage } = query;
    const loadMore = useCallback(() => {
      if (hasNextPage && !isFetching) {
        fetchNextPage().catch(() => undefined);
      }
    }, [hasNextPage, isFetching, fetchNextPage]);
    const sentinelRef = useLoadMoreSentinel({
      enabled: hasNextPage && !isError,
      loadMore,
    });
    return {
      members: query.data?.pages.flatMap((page) => page.data) ?? [],
      search,
      setSearch,
      isEnabled,
      isLoading:
        query.isLoading || (query.isPlaceholderData && query.isFetching),
      isError: isError && !query.isFetchNextPageError && !query.data,
      loadMoreFailed: query.isFetchNextPageError,
      refreshFailed: isError && !query.isFetchNextPageError && !!query.data,
      isLoadingMore: query.isFetchingNextPage,
      retry: () => {
        const retried = query.isFetchNextPageError
          ? fetchNextPage()
          : query.refetch();
        return retried.then(() => undefined);
      },
      sentinelRef,
    };
  },
};

export const projectMembersMutations = {
  useUpdateMemberRole: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (variables: { memberId: string; role: string }) => void;
    onError: (error: Error) => void;
  }) => {
    return useMutation({
      mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
        projectMembersApi.update(memberId, { role }),
      onSuccess: (_data, variables) => {
        onSuccess(variables);
      },
      onError,
    });
  },
};

function useMemberListEnabled() {
  const { data: showProjectMembers } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );
  const { platform } = platformHooks.useCurrentPlatform();
  return !!showProjectMembers && platform.plan.projectRolesEnabled;
}

export const MEMBER_PAGES_KEY = (projectId: string | null) => [
  'project-members',
  projectId,
  'pages',
];
const MEMBER_PAGE_SIZE = 50;
const MEMBER_SEARCH_DEBOUNCE_MS = 300;

export type MemberPicker = ReturnType<
  typeof projectMembersHooks.useMemberPicker
>;
