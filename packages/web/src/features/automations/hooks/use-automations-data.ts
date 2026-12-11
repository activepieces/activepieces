import { FlowStatus } from '@activepieces/shared';
import {
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { flowsApi } from '@/features/flows/api/flows-api';
import { foldersApi } from '@/features/folders/api/folders-api';
import { tablesApi } from '@/features/tables/api/tables-api';

import { automationsAgentsApi } from '../api/agents-list';
import {
  AutomationType,
  AutomationsFilters,
  AutomationsKind,
  AutomationsPageKind,
  AutomationsSort,
  FolderView,
  ListItem,
} from '../lib/types';
import { automationsUtils, ROOT_ITEMS_LIMIT } from '../lib/utils';

export function useAutomationsData({
  projectId,
  kind,
  agentsVisible,
  filters,
  folderView,
  pinnedIds,
  sort,
  page,
  pageSize,
  foldersEnabled,
}: {
  projectId: string;
  kind: AutomationsPageKind;
  agentsVisible: boolean;
  filters: AutomationsFilters;
  folderView: FolderView;
  pinnedIds: Set<string>;
  sort: AutomationsSort;
  page: number;
  pageSize: number;
  foldersEnabled: boolean;
}) {
  const queryClient = useQueryClient();
  const effectiveView = useMemo<FolderView>(
    () => (foldersEnabled ? folderView : { type: 'all' }),
    [foldersEnabled, folderView],
  );

  const foldersQuery = useQuery({
    queryKey: ['folders', projectId],
    queryFn: () => foldersApi.list(),
    staleTime: STALE_TIME,
    refetchOnMount: 'always',
    enabled: foldersEnabled,
  });

  const isTables = kind === 'table';
  const wantsType = (type: AutomationType) =>
    filters.typeFilter.length === 0 || filters.typeFilter.includes(type);
  const flowOnlyFilters =
    filters.statusFilter.length > 0 || filters.connectionFilter.length > 0;
  const withFlows = isTables || wantsType('flow');
  const withAgents =
    !isTables && agentsVisible && wantsType('agent') && !flowOnlyFilters;

  const serverFolderId = automationsUtils.serverFolderId(effectiveView);
  const spaces = automationsUtils.spacesToShow({
    currentProjectId: projectId,
    spaceFilter: filters.spaceFilter,
  });
  const otherSpaceIds =
    effectiveView.type === 'all' || effectiveView.type === 'favorites'
      ? spaces.others
      : [];

  const primaryQuery = useQuery({
    queryKey: [
      isTables ? QUERY_ROOT.table : QUERY_ROOT.flow,
      projectId,
      serverFolderId ?? 'all',
      filters.searchTerm,
      filters.statusFilter,
      filters.connectionFilter,
      sort,
    ],
    queryFn: () =>
      listPrimary({
        projectId,
        isTables,
        folderId: serverFolderId,
        filters,
        sort,
      }),
    staleTime: STALE_TIME,
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
    enabled: withFlows && spaces.current,
  });

  const agentsQuery = useQuery({
    queryKey: [QUERY_ROOT.agent, 'automations-list', projectId],
    queryFn: async (): Promise<ListItem[]> => {
      const agents = await automationsAgentsApi.listAll({ projectId });
      return agents.map(automationsUtils.agentToItem);
    },
    staleTime: STALE_TIME,
    refetchOnMount: 'always',
    enabled: withAgents && spaces.current,
  });

  const otherQueries = useQueries({
    queries: otherSpaceIds.map((otherId) => ({
      queryKey: [
        'automations-other-space',
        otherId,
        kind,
        withFlows,
        withAgents,
        filters.searchTerm,
        filters.statusFilter,
        filters.connectionFilter,
        sort,
      ],
      queryFn: async (): Promise<ListItem[]> => {
        const [primary, agents] = await Promise.all([
          withFlows
            ? listPrimary({
                projectId: otherId,
                isTables,
                folderId: undefined,
                filters,
                sort,
              })
            : EMPTY,
          withAgents
            ? automationsAgentsApi
                .listAll({ projectId: otherId })
                .then((list) => list.map(automationsUtils.agentToItem))
            : EMPTY,
        ]);
        return [...primary, ...agents];
      },
      staleTime: STALE_TIME,
    })),
    combine: combineOtherSpaces,
  });

  const primaryItems = withFlows && spaces.current ? primaryQuery.data : EMPTY;
  const currentAgents = withAgents && spaces.current ? agentsQuery.data : EMPTY;
  const otherItems = otherQueries.items;
  const agentItems = useMemo(
    () => [
      ...(currentAgents ?? []),
      ...otherItems.filter((item) => item.type === 'agent'),
    ],
    [currentAgents, otherItems],
  );
  const otherPrimary = useMemo(
    () => otherItems.filter((item) => item.type !== 'agent'),
    [otherItems],
  );
  const visibleItems = useMemo(() => {
    const matchingAgents = (agentItems ?? []).filter((item) =>
      item.name.toLowerCase().includes(filters.searchTerm.trim().toLowerCase()),
    );
    return automationsUtils.sortItems({
      items: automationsUtils.filterItems({
        items: [...(primaryItems ?? []), ...otherPrimary, ...matchingAgents],
        view: effectiveView,
        pinnedIds,
        ownerFilter: filters.ownerFilter,
        madeByAssistant: filters.madeByAssistant,
      }),
      sort,
    });
  }, [
    primaryItems,
    otherPrimary,
    agentItems,
    effectiveView,
    pinnedIds,
    filters.ownerFilter,
    filters.madeByAssistant,
    filters.searchTerm,
    sort,
  ]);

  const folderCounts = useMemo(() => {
    const agentCounts = automationsUtils.countByFolder(currentAgents ?? []);
    if (!withFlows) {
      return agentCounts;
    }
    return new Map(
      (foldersQuery.data ?? []).map((folder) => [
        folder.id,
        (isTables ? folder.numberOfTables : folder.numberOfFlows) +
          (agentCounts.get(folder.id) ?? 0),
      ]),
    );
  }, [withFlows, isTables, currentAgents, foldersQuery.data]);

  const pageItems = automationsUtils.paginate({
    items: visibleItems,
    page,
    pageSize,
  });

  const invalidateAll = useCallback(() => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['folders'] }),
      queryClient.invalidateQueries({ queryKey: ['root-flows'] }),
      queryClient.invalidateQueries({ queryKey: ['root-tables'] }),
      queryClient.invalidateQueries({ queryKey: ['agents'] }),
      queryClient.invalidateQueries({ queryKey: ['automations-other-space'] }),
    ]);
  }, [queryClient]);

  const usesPrimary = withFlows && spaces.current;
  const usesAgents = withAgents && spaces.current;
  const queries = [
    usesPrimary ? primaryQuery : null,
    usesAgents ? agentsQuery : null,
    otherQueries,
  ].filter((query) => query !== null);
  const listQueries = [
    usesPrimary ? primaryQuery : null,
    otherSpaceIds.length > 0 ? otherQueries : null,
  ].filter((query) => query !== null);
  const agentsFailed = usesAgents && agentsQuery.isLoadingError;
  const isError =
    listQueries.some((query) => query.isLoadingError) ||
    (agentsFailed && listQueries.length === 0);

  return {
    folders: foldersQuery.data ?? [],
    folderCounts,
    isFoldersLoading: foldersEnabled && foldersQuery.isLoading,
    isFoldersReady: foldersEnabled && foldersQuery.isSuccess,
    items: pageItems,
    totalItems: visibleItems.length,
    isTruncated: (primaryItems?.length ?? 0) >= ROOT_ITEMS_LIMIT,
    isLoading: queries.some((query) => query.isLoading),
    isFetching: queries.some((query) => query.isFetching),
    isError,
    isAgentsError: agentsFailed && !isError,
    retryAgents: () => agentsQuery.refetch(),
    isPlaceholderData: primaryQuery.isPlaceholderData,
    invalidateAll,
  };
}

function combineOtherSpaces(
  results: {
    data: ListItem[] | undefined;
    isLoading: boolean;
    isFetching: boolean;
    isLoadingError: boolean;
  }[],
) {
  return {
    items: results.flatMap((result) => result.data ?? []),
    isLoading: results.some((result) => result.isLoading),
    isFetching: results.some((result) => result.isFetching),
    isLoadingError: results.some((result) => result.isLoadingError),
  };
}

async function listPrimary({
  projectId,
  isTables,
  folderId,
  filters,
  sort,
}: {
  projectId: string;
  isTables: boolean;
  folderId: string | undefined;
  filters: AutomationsFilters;
  sort: AutomationsSort;
}): Promise<ListItem[]> {
  const sortBy = sort === 'default' ? undefined : 'NAME';
  const order =
    sort === 'name-asc' ? 'ASC' : sort === 'name-desc' ? 'DESC' : undefined;
  if (isTables) {
    const tables = await tablesApi.list({
      projectId,
      folderId,
      limit: ROOT_ITEMS_LIMIT,
      cursor: undefined,
      name: filters.searchTerm || undefined,
      sortBy,
      order,
    });
    return tables.data.map(automationsUtils.tableToItem);
  }
  const flows = await flowsApi.list({
    projectId,
    folderId,
    limit: ROOT_ITEMS_LIMIT,
    cursor: undefined,
    name: filters.searchTerm || undefined,
    status:
      filters.statusFilter.length > 0
        ? filters.statusFilter.filter(isFlowStatus)
        : undefined,
    connectionExternalIds:
      filters.connectionFilter.length > 0
        ? filters.connectionFilter
        : undefined,
    sortBy,
    order,
    summary: true,
  });
  return flows.data.map(automationsUtils.flowToItem);
}

function isFlowStatus(value: string): value is FlowStatus {
  return value === FlowStatus.ENABLED || value === FlowStatus.DISABLED;
}

const STALE_TIME = 30_000;
const EMPTY: ListItem[] = [];
const QUERY_ROOT: Record<AutomationsKind, string> = {
  flow: 'root-flows',
  table: 'root-tables',
  agent: 'agents',
};
