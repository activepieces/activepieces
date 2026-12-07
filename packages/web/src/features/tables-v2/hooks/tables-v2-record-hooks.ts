import { chunk, SeekPage } from '@activepieces/core-utils';
import {
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  tableV2RecordOrder,
  TableV2SortKey,
} from '@activepieces/shared';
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
import { tablesV2QueryKeys, RecordsRef } from '../lib/tables-v2-query-keys';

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

  useSaveCellChanges: ({ tableExternalId, sort, fields }: SaveCellsRef) => {
    const queryClient = useQueryClient();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
    const viewRecordsKey = tablesV2QueryKeys.viewRecords({
      tableExternalId,
      sort,
    });
    const sortedFieldIds = new Set(sort.map((key) => key.fieldExternalId));
    const mutationKey = tablesV2QueryKeys.saveCells({ tableExternalId });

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
      mutationKey,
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
      onMutate: async (changes) => {
        const editedRecordIds = recordIdsChangedIn({
          changes,
          fieldIds: sortedFieldIds,
        });
        if (editedRecordIds.size > 0) {
          await queryClient.cancelQueries({ queryKey: viewRecordsKey });
        }
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.newValue,
        });
        if (editedRecordIds.size > 0) {
          queryClient.setQueryData<RecordPages>(viewRecordsKey, (recordPages) =>
            recordPages
              ? moveEditedRecords({
                  recordPages,
                  editedRecordIds,
                  sort,
                  fields,
                })
              : recordPages,
          );
        }
      },
      onError: (_error, changes) => {
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.previousValue,
        });
        internalErrorToast();
      },
      onSettled: (_data, _error, changes) => {
        const isLastPendingSave = queryClient.isMutating({ mutationKey }) === 1;
        if (
          isLastPendingSave &&
          recordIdsChangedIn({ changes, fieldIds: sortedFieldIds }).size > 0
        ) {
          queryClient
            .invalidateQueries({ queryKey: viewRecordsKey })
            .catch(() => undefined);
        }
      },
    });
  },
};

function recordIdsChangedIn({
  changes,
  fieldIds,
}: {
  changes: CellChange[];
  fieldIds: Set<string>;
}): Set<string> {
  return new Set(
    changes
      .filter((change) => fieldIds.has(change.columnId))
      .map((change) => change.rowId),
  );
}

function moveEditedRecords({
  recordPages,
  editedRecordIds,
  sort,
  fields,
}: {
  recordPages: RecordPages;
  editedRecordIds: Set<string>;
  sort: TableV2SortKey[];
  fields: TableV2FieldResponse[];
}): RecordPages {
  const { pages } = recordPages;
  const records = tableV2RecordOrder.moveEditedRecords({
    loadedRecordsFromServer: pages.flatMap((page) => page.data),
    editedRecordIds,
    sort,
    fields,
    hasLoadedAllRecordsFromServer: isNil(pages.at(-1)?.next),
  });
  const pageEnds = pages.map((_page, index) =>
    pages
      .slice(0, index + 1)
      .reduce((total, page) => total + page.data.length, 0),
  );
  return {
    ...recordPages,
    pages: pages.map((page, index) => ({
      ...page,
      data: records.slice(
        index === 0 ? 0 : pageEnds[index - 1],
        index === pages.length - 1 ? undefined : pageEnds[index],
      ),
    })),
  };
}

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

type SaveCellsRef = RecordsRef & {
  fields: TableV2FieldResponse[];
};

type RecordPages = InfiniteData<SeekPage<TableV2Record>>;

type UpdatedRecord = {
  id: string;
  fields: Record<string, unknown>;
};
