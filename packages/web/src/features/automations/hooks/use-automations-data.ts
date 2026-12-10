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
  AutomationsFilters,
  AutomationsKind,
  AutomationsSort,
  FolderView,
  ListItem,
} from '../lib/types';
import { automationsUtils, ROOT_ITEMS_LIMIT } from '../lib/utils';

export function useAutomationsData({
  projectId,
  kind,
  filters,
  folderView,
  pinnedIds,
  sort,
  page,
  pageSize,
  foldersEnabled,
}: {
  projectId: string;
  kind: AutomationsKind;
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

  const serverFolderId =
    kind === 'agent'
      ? undefined
      : automationsUtils.serverFolderId(effectiveView);
  const nameSort = sort === 'default' ? undefined : 'NAME';
  const order =
    sort === 'name-asc' ? 'ASC' : sort === 'name-desc' ? 'DESC' : undefined;

  const itemsQuery = useQuery({
    queryKey:
      kind === 'agent'
        ? [QUERY_ROOT.agent, 'automations-list', projectId]
        : [
            QUERY_ROOT[kind],
            projectId,
            serverFolderId ?? 'all',
            filters.searchTerm,
            filters.statusFilter,
            filters.connectionFilter,
            sort,
          ],
    queryFn: async (): Promise<ListItem[]> => {
      if (kind === 'agent') {
        const agents = await automationsAgentsApi.listAll({ projectId });
        return agents.map(automationsUtils.agentToItem);
      }
      if (kind === 'flow') {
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
  });

  const loadedItems = itemsQuery.data;
  const visibleItems = useMemo(
    () =>
      automationsUtils.sortItems({
        items: automationsUtils.filterItems({
          items: loadedItems ?? [],
          view: effectiveView,
          pinnedIds,
          ownerFilter: filters.ownerFilter,
          nameSearch: kind === 'agent' ? filters.searchTerm : '',
        }),
        sort,
      }),
    [
      loadedItems,
      effectiveView,
      pinnedIds,
      filters.ownerFilter,
      filters.searchTerm,
      kind,
      sort,
    ],
  );

  const folderCounts = useMemo(() => {
    if (kind === 'agent') {
      return automationsUtils.countByFolder(loadedItems ?? []);
    }
    return new Map(
      (foldersQuery.data ?? []).map((folder) => [
        folder.id,
        kind === 'flow' ? folder.numberOfFlows : folder.numberOfTables,
      ]),
    );
  }, [kind, loadedItems, foldersQuery.data]);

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

  return {
    folders: foldersQuery.data ?? [],
    folderCounts,
    isFoldersLoading: foldersEnabled && foldersQuery.isLoading,
    isFoldersReady: foldersEnabled && foldersQuery.isSuccess,
    items: pageItems,
    totalItems: visibleItems.length,
    isTruncated: (loadedItems?.length ?? 0) >= ROOT_ITEMS_LIMIT,
    isLoading: itemsQuery.isLoading,
    isFetching: itemsQuery.isFetching,
    isError: itemsQuery.isLoadingError,
    isPlaceholderData: itemsQuery.isPlaceholderData,
    invalidateAll,
  };
}

function isFlowStatus(value: string): value is FlowStatus {
  return value === FlowStatus.ENABLED || value === FlowStatus.DISABLED;
}

const STALE_TIME = 30_000;
const QUERY_ROOT: Record<AutomationsKind, string> = {
  flow: 'root-flows',
  table: 'root-tables',
  agent: 'agents',
};
