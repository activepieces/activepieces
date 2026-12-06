import {
  AgentSummary,
  FolderDto,
  PopulatedFlow,
  ProjectWithLimits,
  SeekPage,
  Table,
} from '@activepieces/shared';
import { useQueries } from '@tanstack/react-query';

import { agentsApi } from '@/features/agents/api/agents';
import { flowsApi } from '@/features/flows/api/flows-api';
import { projectCollectionUtils } from '@/features/projects';
import { tablesApi } from '@/features/tables/api/tables-api';
import { api } from '@/lib/api';

function useProjects(): ProjectWithLimits[] {
  const { data } = projectCollectionUtils.useAll();
  return data ?? EMPTY_PROJECTS;
}

function useAllFlows() {
  const projects = useProjects();
  const queries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [...ITEMS_KEY, 'flows', project.id],
      queryFn: () =>
        flowsApi.list({
          projectId: project.id,
          limit: ITEM_LIMIT,
          cursor: undefined,
        }),
      staleTime: STALE_MS,
    })),
  });
  return combine({
    projects,
    queries,
    toItems: (page, project) =>
      page.data.map((flow: PopulatedFlow) => ({ flow, project })),
  });
}

function useAllTables() {
  const projects = useProjects();
  const queries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [...ITEMS_KEY, 'tables', project.id],
      queryFn: () =>
        tablesApi.list({
          projectId: project.id,
          limit: ITEM_LIMIT,
          cursor: undefined,
        }),
      staleTime: STALE_MS,
    })),
  });
  return combine({
    projects,
    queries,
    toItems: (page, project) =>
      page.data.map((table: Table) => ({ table, project })),
  });
}

function useAllAgents(enabled: boolean) {
  const projects = useProjects();
  const queries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [...ITEMS_KEY, 'agents', project.id],
      queryFn: () =>
        agentsApi.list({ projectId: project.id, limit: AGENT_LIMIT }),
      staleTime: STALE_MS,
      enabled,
    })),
  });
  return combine({
    projects,
    queries,
    toItems: (page, project) =>
      page.data.map((agent: AgentSummary) => ({ agent, project })),
  });
}

function useFoldersByProject(): Record<string, FolderDto[]> {
  const projects = useProjects();
  const queries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [...ITEMS_KEY, 'folders', project.id],
      queryFn: () =>
        api.get<SeekPage<FolderDto>>('/v1/folders', {
          projectId: project.id,
          limit: FOLDER_LIMIT,
          cursor: undefined,
        }),
      staleTime: STALE_MS,
    })),
  });
  return Object.fromEntries(
    projects.map((project, index) => [
      project.id,
      queries[index]?.data?.data ?? [],
    ]),
  );
}

function combine<Page, Item>({
  projects,
  queries,
  toItems,
}: {
  projects: ProjectWithLimits[];
  queries: {
    data?: Page;
    isLoading: boolean;
    isError: boolean;
    refetch: () => unknown;
  }[];
  toItems: (page: Page, project: ProjectWithLimits) => Item[];
}) {
  const items = queries.flatMap((query, index) =>
    query.data ? toItems(query.data, projects[index]) : [],
  );
  return {
    projects,
    items,
    isLoading: queries.some((query) => query.isLoading),
    isError: queries.some((query) => query.isError),
    refetch: () => queries.forEach((query) => query.refetch()),
  };
}

const ITEM_LIMIT = 500;
const AGENT_LIMIT = 100;
const FOLDER_LIMIT = 1000;
const STALE_MS = 30 * 1000;
const EMPTY_PROJECTS: ProjectWithLimits[] = [];

export const ITEMS_KEY = ['all-items'];

export const workspaceItemsHooks = {
  useAllFlows,
  useAllTables,
  useAllAgents,
  useFoldersByProject,
};

export type FlowItem = { flow: PopulatedFlow; project: ProjectWithLimits };
export type TableItem = { table: Table; project: ProjectWithLimits };
export type AgentItem = { agent: AgentSummary; project: ProjectWithLimits };
