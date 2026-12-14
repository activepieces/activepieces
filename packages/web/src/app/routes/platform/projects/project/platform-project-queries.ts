import { ProjectWithLimits } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';

import { api } from '@/lib/api';

export const platformProjectQueries = {
  keys: {
    all: ['platform-projects'] as const,
    one: (projectId: string) =>
      ['platform-projects', 'one', projectId] as const,
  },
  useProject(projectId: string) {
    return useQuery({
      queryKey: platformProjectQueries.keys.one(projectId),
      queryFn: () => api.get<ProjectWithLimits>(`/v1/projects/${projectId}`),
      retry: (failureCount, error) =>
        !platformProjectQueries.isNotFound(error) && failureCount < 3,
    });
  },
  isNotFound(error: unknown) {
    const status = api.isError(error) ? error.response?.status : undefined;
    return (
      status === HttpStatusCode.NotFound || status === HttpStatusCode.Forbidden
    );
  },
};

export const projectsListSearch = {
  remember(search: string) {
    localStorage.setItem(PROJECTS_SEARCH_KEY, search);
  },
  read(): string {
    return localStorage.getItem(PROJECTS_SEARCH_KEY) ?? '';
  },
};

export const PIECE_SETS_LIMIT = 100;

const PROJECTS_SEARCH_KEY = 'ap-platform-projects-search';
