import { chunk, SeekPage } from '@activepieces/core-utils';
import { TableV2Record } from '@activepieces/shared';
import {
  InfiniteData,
  keepPreviousData,
  QueryKey,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';
import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2Api } from '../api/tables-v2-api';
import {
  tablesV2QueryKeys,
  RecordsRef,
  TableRef,
} from '../lib/tables-v2-query-keys';

export const tablesV2RecordHooks = {
  useRecordPages: ({ tableExternalId, sort }: RecordsRef) =>
    useInfiniteQuery<
      SeekPage<TableV2Record>,
      Error,
      RecordPages,
      QueryKey,
      string | undefined
    >({
      queryKey: tablesV2QueryKeys.viewRecords({ tableExternalId, sort }),
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      queryFn: ({ pageParam }) =>
        tablesV2Api.listRecords({
          tableExternalId,
          request: {
            limit: RECORDS_PAGE_SIZE,
            cursor: pageParam,
            sort: sort.length > 0 ? sort : undefined,
          },
        }),
      placeholderData: keepPreviousData,
      refetchOnMount: 'always',
    }),

  useSaveCellChanges: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });

    const writeCellValuesToQueryData = ({
      changes,
      pickValue,
    }: {
      changes: CellChange[];
      pickValue: (change: CellChange) => unknown;
    }) =>
      queryClient.setQueriesData<RecordPages>(
        { queryKey: recordsKey },
        (recordPages) =>
          recordPages
            ? applyCellChanges({ recordPages, changes, pickValue })
            : recordPages,
      );

    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async (changes: CellChange[]) => {
        for (const records of chunk(
          toUpdatedRecords(changes),
          MAX_RECORDS_PER_REQUEST,
        )) {
          await tablesV2Api.updateRecords({
            tableExternalId,
            request: { records },
          });
        }
      },
      onMutate: (changes) => {
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.newValue,
        });
      },
      onError: (_error, changes) => {
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.previousValue,
        });
        internalErrorToast();
      },
    });
  },
};

function toUpdatedRecords(changes: CellChange[]): UpdatedRecord[] {
  return [...Map.groupBy(changes, (change) => change.rowId)].map(
    ([id, recordChanges]) => ({
      id,
      fields: Object.fromEntries(
        recordChanges.map((change) => [change.columnId, change.newValue]),
      ),
    }),
  );
}

function applyCellChanges({
  recordPages,
  changes,
  pickValue,
}: {
  recordPages: RecordPages;
  changes: CellChange[];
  pickValue: (change: CellChange) => unknown;
}): RecordPages {
  const changesByRecordId = Map.groupBy(changes, (change) => change.rowId);
  return {
    ...recordPages,
    pages: recordPages.pages.map((page) => ({
      ...page,
      data: page.data.map((record) => {
        const recordChanges = changesByRecordId.get(record.id);
        if (!recordChanges) {
          return record;
        }
        return {
          ...record,
          fields: {
            ...record.fields,
            ...Object.fromEntries(
              recordChanges.map((change) => [
                change.columnId,
                pickValue(change),
              ]),
            ),
          },
        };
      }),
    })),
  };
}

const RECORDS_PAGE_SIZE = 200;
const MAX_RECORDS_PER_REQUEST = 200;

type RecordPages = InfiniteData<SeekPage<TableV2Record>>;

type UpdatedRecord = {
  id: string;
  fields: Record<string, unknown>;
};
