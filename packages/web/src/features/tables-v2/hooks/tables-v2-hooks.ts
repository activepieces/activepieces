import { ErrorCode, SeekPage } from '@activepieces/core-utils';
import { TableV2Record } from '@activepieces/shared';
import {
  InfiniteData,
  QueryKey,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { tablesV2Api } from '../api/tables-v2-api';

export const tablesV2Hooks = {
  useTable: ({ tableExternalId }: { tableExternalId: string }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useFields: ({
    tableExternalId,
    refetchOnMount = 'always',
  }: {
    tableExternalId: string;
    refetchOnMount?: boolean | 'always';
  }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount,
      retry: retryUnlessTableNotFound,
    }),

  useRecordPages: ({ tableExternalId }: { tableExternalId: string }) =>
    useInfiniteQuery<
      SeekPage<TableV2Record>,
      Error,
      InfiniteData<SeekPage<TableV2Record>>,
      QueryKey,
      string | undefined
    >({
      queryKey: tablesV2QueryKeys.records({ tableExternalId }),
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      queryFn: ({ pageParam }) =>
        tablesV2Api.listRecords({
          tableExternalId,
          request: { limit: RECORDS_PAGE_SIZE, cursor: pageParam },
        }),
      refetchOnMount: 'always',
    }),
};

function retryUnlessTableNotFound(failureCount: number, error: Error) {
  return (
    !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
    failureCount < MAX_QUERY_RETRIES
  );
}

const tablesV2QueryKeys = {
  table: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
  ],
  fields: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'records',
  ],
};

const RECORDS_PAGE_SIZE = 200;
const MAX_QUERY_RETRIES = 3;
