import { ErrorCode, SeekPage } from '@activepieces/core-utils';
import { TableV2Record } from '@activepieces/shared';
import {
  InfiniteData,
  QueryKey,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';

import { api } from '@/lib/api';

import { tablesV2Api } from '../api/tables-v2-api';

export const tablesV2Hooks = {
  useTable: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useFields: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useRecordPages: ({ tableExternalId }: TableRef) =>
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
  table: ({ tableExternalId }: TableRef) => ['tables-v2', tableExternalId],
  fields: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'records',
  ],
};

const RECORDS_PAGE_SIZE = 200;
const MAX_QUERY_RETRIES = 3;

type TableRef = {
  tableExternalId: string;
};
