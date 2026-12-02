import { SeekPage } from '@activepieces/core-utils';
import { TableV2Record } from '@activepieces/shared';
import {
  InfiniteData,
  QueryKey,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';

import { tablesV2Api } from '../api/tables-v2-api';

export const tablesV2Hooks = {
  useTable: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2Keys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
    }),

  useFields: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2Keys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount: 'always',
    }),

  useRecordPages: ({ tableExternalId }: TableRef) =>
    useInfiniteQuery<
      SeekPage<TableV2Record>,
      Error,
      InfiniteData<SeekPage<TableV2Record>>,
      QueryKey,
      string | undefined
    >({
      queryKey: tablesV2Keys.records({ tableExternalId }),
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

const tablesV2Keys = {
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

type TableRef = {
  tableExternalId: string;
};
