import { FlowStatus } from '@activepieces/shared';
import {
  keepPreviousData,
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
  const nameSort = sort === 'default' ? undefined : 'NAME';
  const order =
    sort === 'name-asc' ? 'ASC' : sort === 'name-desc' ? 'DESC' : undefined;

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
    queryFn: async (): Promise<ListItem[]> => {
      if (!isTables) {
        const flows = await flowsApi.list({
          projectId,
          folderId: serverFolderId,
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
          sortBy: nameSort,
          order,
          summary: true,
        });
        return flows.data.map(automationsUtils.flowToItem);
      }
      const tables = await tablesApi.list({
        projectId,
        folderId: serverFolderId,
        limit: ROOT_ITEMS_LIMIT,
        cursor: undefined,
        name: filters.searchTerm || undefined,
        sortBy: nameSort,
        order,
      });
      return tables.data.map(automationsUtils.tableToItem);
    },
    staleTime: STALE_TIME,
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
    enabled: withFlows,
  });

  const agentsQuery = useQuery({
    queryKey: [QUERY_ROOT.agent, 'automations-list', projectId],
    queryFn: async (): Promise<ListItem[]> => {
      const agents = await automationsAgentsApi.listAll({ projectId });
      return agents.map(automationsUtils.agentToItem);
    },
    staleTime: STALE_TIME,
    refetchOnMount: 'always',
    enabled: withAgents,
  });

  const primaryItems = withFlows ? primaryQuery.data : EMPTY;
  const agentItems = withAgents ? agentsQuery.data : EMPTY;
  const visibleItems = useMemo(() => {
    const matchingAgents = (agentItems ?? []).filter((item) =>
      item.name.toLowerCase().includes(filters.searchTerm.trim().toLowerCase()),
    );
    return automationsUtils.sortItems({
      items: automationsUtils.filterItems({
        items: [...(primaryItems ?? []), ...matchingAgents],
        view: effectiveView,
        pinnedIds,
        ownerFilter: filters.ownerFilter,
        madeByAssistant: filters.madeByAssistant,
      }),
      sort,
    });
  }, [
    primaryItems,
    agentItems,
    effectiveView,
    pinnedIds,
    filters.ownerFilter,
    filters.madeByAssistant,
    filters.searchTerm,
    sort,
  ]);

  const folderCounts = useMemo(() => {
    const agentCounts = automationsUtils.countByFolder(agentItems ?? []);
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
  }, [withFlows, isTables, agentItems, foldersQuery.data]);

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
    ]);
  }, [queryClient]);

  const queries = [
    withFlows ? primaryQuery : null,
    withAgents ? agentsQuery : null,
  ].filter((query) => query !== null);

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
    isError: queries.some((query) => query.isLoadingError),
    isPlaceholderData: primaryQuery.isPlaceholderData,
    invalidateAll,
  };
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
