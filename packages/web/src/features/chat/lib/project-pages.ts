import {
  PROJECT_PAGE_KIND,
  ProjectPage,
  ProjectPageContext,
  ProjectPageFilters,
} from '@activepieces/shared';
import { t } from 'i18next';
import { matchPath } from 'react-router-dom';

import { routesThatRequireProjectId as routes } from '@/lib/route-utils';

function match({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}): ProjectPageMatch | null {
  const found = PAGES.map((entry) => ({
    entry,
    params: matchPath({ path: entry.pattern, end: false }, pathname)?.params,
  })).find(({ params }) => params !== undefined);
  if (found?.params === undefined) {
    return null;
  }
  const { entry, params } = found;
  const id = entry.idParam === undefined ? undefined : params[entry.idParam];
  const filters = readFilters({ keys: entry.filters ?? [], search });
  return {
    name: entry.name(),
    context: {
      kind: PROJECT_PAGE_KIND,
      page: entry.page,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(id ? { id } : {}),
      ...(filters ? { filters } : {}),
    },
  };
}

function inProject(route: string): string {
  return `/projects/:projectId${route}`;
}

function readFilters({
  keys,
  search,
}: {
  keys: FilterKey[];
  search: string;
}): ProjectPageFilters | undefined {
  const params = new URLSearchParams(search);
  const filters = Object.fromEntries(
    keys.flatMap((key) => {
      const values = params.getAll(key);
      if (values.length === 0) {
        return [];
      }
      return [[key, DATE_FILTERS.includes(key) ? values[0] : values]];
    }),
  );
  const parsed = ProjectPageFilters.safeParse(filters);
  return parsed.success && Object.keys(parsed.data).length > 0
    ? parsed.data
    : undefined;
}

const DATE_FILTERS: FilterKey[] = ['createdAfter', 'createdBefore'];

const PAGES: ProjectPageEntry[] = [
  {
    pattern: inProject(routes.singleRun),
    page: ProjectPage.RUN,
    name: () => t('Run'),
    idParam: 'runId',
  },
  {
    pattern: inProject(routes.runs),
    page: ProjectPage.RUNS,
    name: () => t('Runs'),
    filters: ['status', 'flowId', 'createdAfter', 'createdBefore'],
  },
  {
    pattern: inProject(routes.flows),
    page: ProjectPage.FLOWS,
    name: () => t('Flows'),
  },
  {
    pattern: inProject(routes.automations),
    page: ProjectPage.AUTOMATIONS,
    name: () => t('Automations'),
  },
  {
    pattern: inProject(routes.connections),
    page: ProjectPage.CONNECTIONS,
    name: () => t('Connections'),
    filters: ['status'],
  },
  {
    pattern: inProject(routes.variables),
    page: ProjectPage.VARIABLES,
    name: () => t('Variables'),
  },
  {
    pattern: inProject(routes.singleAgentRuns),
    page: ProjectPage.AGENT_RUNS,
    name: () => t('Runs'),
    idParam: 'agentId',
  },
  {
    pattern: inProject(routes.singleAgent),
    page: ProjectPage.AGENT,
    name: () => t('Agent'),
    idParam: 'agentId',
  },
  {
    pattern: inProject(routes.tables),
    page: ProjectPage.TABLES,
    name: () => t('Tables'),
  },
  {
    pattern: inProject(routes.settings),
    page: ProjectPage.SETTINGS,
    name: () => t('Settings'),
  },
  {
    pattern: inProject(routes.singleRelease),
    page: ProjectPage.RELEASE,
    name: () => t('Release'),
    idParam: 'releaseId',
  },
  {
    pattern: inProject(routes.releases),
    page: ProjectPage.RELEASES,
    name: () => t('Releases'),
  },
  {
    pattern: inProject(routes.approvals),
    page: ProjectPage.APPROVALS,
    name: () => t('Approvals'),
  },
  { pattern: '/agents', page: ProjectPage.AGENTS, name: () => t('Agents') },
  {
    pattern: '/account-settings',
    page: ProjectPage.ACCOUNT_SETTINGS,
    name: () => t('Account Settings'),
  },
];

export const projectPageUtils = { match, inProject };

type FilterKey = keyof ProjectPageFilters;

type ProjectPageEntry = {
  pattern: string;
  page: ProjectPage;
  name: () => string;
  idParam?: string;
  filters?: FilterKey[];
};

export type ProjectPageMatch = {
  name: string;
  context: ProjectPageContext;
};
