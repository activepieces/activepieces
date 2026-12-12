import { AppConnectionScope, AppConnectionStatus } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';

import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
} from '@/components/custom/data-table';

import { platformAppConnectionsApi } from '../api/platform-app-connections-api';

export const PLATFORM_CONNECTIONS_WHERE_PARAM = 'where';
export const PLATFORM_CONNECTIONS_WHERE_GLOBAL = 'global';

export const platformAppConnectionsKeys = {
  list: (searchParams: string) =>
    ['platform-app-connections', searchParams] as const,
  owners: () => ['platform-app-connections', 'owners'] as const,
};

export const platformAppConnectionsQueries = {
  useList: () => {
    const [searchParams] = useSearchParams();
    return useQuery({
      queryKey: platformAppConnectionsKeys.list(searchParams.toString()),
      staleTime: 0,
      gcTime: 0,
      queryFn: () => {
        const cursor = searchParams.get(CURSOR_QUERY_PARAM);
        const limit = searchParams.get(LIMIT_QUERY_PARAM);
        const status = searchParams.getAll('status') as AppConnectionStatus[];
        const where = searchParams.get(PLATFORM_CONNECTIONS_WHERE_PARAM);
        const isGlobal = where === PLATFORM_CONNECTIONS_WHERE_GLOBAL;
        const projectIds = [
          ...searchParams.getAll('projectIds'),
          ...(where && !isGlobal ? [where] : []),
        ];
        const ownerIds = searchParams.getAll('ownerIds');
        const pieceNames = searchParams.getAll('pieceName');
        return platformAppConnectionsApi.list({
          cursor: cursor ?? undefined,
          limit: limit ? parseInt(limit) : undefined,
          displayName: searchParams.get('displayName') ?? undefined,
          pieceName: pieceNames.length > 0 ? pieceNames : undefined,
          scope: isGlobal ? AppConnectionScope.PLATFORM : undefined,
          status: status.length > 0 ? status : undefined,
          projectIds: projectIds.length > 0 ? projectIds : undefined,
          ownerIds: ownerIds.length > 0 ? ownerIds : undefined,
        });
      },
    });
  },
  useOwners: () =>
    useQuery({
      queryKey: platformAppConnectionsKeys.owners(),
      queryFn: () => platformAppConnectionsApi.listOwners(),
    }),
};
