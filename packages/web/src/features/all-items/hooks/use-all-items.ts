import { SeekPage } from '@activepieces/core-utils';
import {
  PopulatedFlow,
  ProjectWithLimits,
  TableWithRowCount,
} from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { projectCollectionUtils } from '@/features/projects';

import { allItemsApi } from '../api/all-items-api';

function useAllFlows() {
  return useAllProjectsItems({
    kind: 'flows',
    fetchPage: (cursor) => allItemsApi.listFlows({ limit: PAGE_SIZE, cursor }),
    toItem: toFlowItem,
  });
}

function useAllTables() {
  return useAllProjectsItems({
    kind: 'tables',
    fetchPage: (cursor) => allItemsApi.listTables({ limit: PAGE_SIZE, cursor }),
    toItem: toTableItem,
  });
}

function useSyncFlowStatus() {
  const queryClient = useQueryClient();
  return useCallback(
    (changed: PopulatedFlow) =>
      queryClient.setQueryData<PopulatedFlow[]>(
        [...ALL_ITEMS_KEY, 'flows'],
        (current) =>
          current?.map((flow) =>
            flow.id === changed.id
              ? { ...flow, status: changed.status, updated: changed.updated }
              : flow,
          ),
      ),
    [queryClient],
  );
}

function useAllProjectsItems<Raw extends { projectId: string }, Item>({
  kind,
  fetchPage,
  toItem,
}: {
  kind: 'flows' | 'tables';
  fetchPage: (cursor: string | undefined) => Promise<SeekPage<Raw>>;
  toItem: (pair: { item: Raw; project: ProjectWithLimits }) => Item;
}) {
  const { data: projects = EMPTY_PROJECTS } = projectCollectionUtils.useAll();
  const query = useQuery({
    queryKey: [...ALL_ITEMS_KEY, kind],
    queryFn: () => fetchAllPages({ fetchPage }),
    refetchOnMount: 'always',
  });
  const items = useMemo(() => {
    const byId = new Map(projects.map((project) => [project.id, project]));
    return (query.data ?? []).flatMap((item) => {
      const project = byId.get(item.projectId);
      return project ? [toItem({ item, project })] : [];
    });
  }, [query.data, projects, toItem]);
  return {
    projects,
    items,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

function toFlowItem({
  item,
  project,
}: {
  item: PopulatedFlow;
  project: ProjectWithLimits;
}): FlowItem {
  return { flow: item, project };
}

function toTableItem({
  item,
  project,
}: {
  item: TableWithRowCount;
  project: ProjectWithLimits;
}): TableItem {
  return { table: item, project };
}

async function fetchAllPages<Item>({
  fetchPage,
}: {
  fetchPage: (cursor: string | undefined) => Promise<SeekPage<Item>>;
}): Promise<Item[]> {
  const pages: Item[][] = [];
  let cursor: string | undefined = undefined;
  do {
    const page: SeekPage<Item> = await fetchPage(cursor);
    pages.push(page.data);
    cursor = page.next ?? undefined;
  } while (cursor);
  return pages.flat();
}

const EMPTY_PROJECTS: ProjectWithLimits[] = [];
const PAGE_SIZE = 1000;

export const ALL_ITEMS_KEY = ['all-items'];

export const allItemsHooks = { useAllFlows, useAllTables, useSyncFlowStatus };

export type FlowItem = { flow: PopulatedFlow; project: ProjectWithLimits };
export type TableItem = {
  table: TableWithRowCount;
  project: ProjectWithLimits;
};
