import { SeekPage } from '@activepieces/core-utils';
import {
  ListProjectRequestForPlatformQueryParams,
  ProjectWithLimits,
} from '@activepieces/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';

import { CURSOR_QUERY_PARAM } from '@/components/custom/data-table';
import { ApStorage } from '@/lib/ap-browser-storage';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const platformProjectQueries = {
  keys: {
    all: ['platform-projects'] as const,
    pages: ['platform-projects', 'page'] as const,
    page: (params: ListProjectRequestForPlatformQueryParams) =>
      ['platform-projects', 'page', params] as const,
    one: (projectId: string) =>
      ['platform-projects', 'one', projectId] as const,
  },
  usePage(params: ListProjectRequestForPlatformQueryParams) {
    return useQuery({
      queryKey: platformProjectQueries.keys.page(params),
      queryFn: () =>
        api.get<SeekPage<ProjectWithLimits>>('/v1/projects', params),
      placeholderData: keepPreviousData,
    });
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
    const params = new URLSearchParams(search);
    params.delete(CURSOR_QUERY_PARAM);
    const kept = params.toString();
    ApStorage.getInstance().setItem(searchKey(), kept ? `?${kept}` : '');
  },
  read(): string {
    return ApStorage.getInstance().getItem(searchKey()) ?? '';
  },
};

function searchKey(): string {
  return `${PROJECTS_SEARCH_KEY}:${authenticationSession.getPlatformId()}:${authenticationSession.getCurrentUserId()}`;
}

export const PIECE_SETS_LIMIT = 100;

const PROJECTS_SEARCH_KEY = 'ap-platform-projects-search';
