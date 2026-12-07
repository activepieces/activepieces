import { chunk, SeekPage } from '@activepieces/core-utils';
import {
  isNil,
  TableV2FieldResponse,
  tableV2FilterGroup,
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
  useQuery,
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
  useRecordPages: ({ tableExternalId, sort, filters }: RecordsRef) =>
    useInfiniteQuery<
      SeekPage<TableV2Record>,
      Error,
      RecordPages,
      QueryKey,
      string | undefined
    >({
      queryKey: tablesV2QueryKeys.viewRecords({
        tableExternalId,
        sort,
        filters,
      }),
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      queryFn: ({ pageParam }) =>
        tablesV2Api.listRecords({
          tableExternalId,
          request: {
            limit: RECORDS_PAGE_SIZE,
            cursor: pageParam,
            sort: sort.length > 0 ? sort : undefined,
            filters,
          },
        }),
      placeholderData: keepPreviousData,
      refetchOnMount: 'always',
    }),

  useInsertRecords: ({ tableExternalId }: TableRef) =>
    useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async (
        recordsFields: Record<string, unknown>[],
      ): Promise<TableV2Record[]> => {
        const insertedRecords: TableV2Record[] = [];
        for (const records of chunk(
          recordsFields.map((fields) => ({ fields })),
          MAX_RECORDS_PER_REQUEST,
        )) {
          const response = await tablesV2Api.insertRecords({
            tableExternalId,
            request: { records, typecast: true },
          });
          insertedRecords.push(...response.records);
        }
        return insertedRecords;
      },
      onError: () => internalErrorToast(),
    }),

  useCreateRecord: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async (fields: Record<string, unknown>) => {
        const response = await tablesV2Api.insertRecords({
          tableExternalId,
          request: { records: [{ fields }], typecast: true },
        });
        return response.records[0];
      },
      onSuccess: () =>
        queryClient
          .invalidateQueries({
            queryKey: tablesV2QueryKeys.records({ tableExternalId }),
          })
          .catch(() => undefined),
      onError: () => internalErrorToast(),
    });
  },

  useDuplicateRecords: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async (recordsFields: Record<string, unknown>[]) => {
        for (const records of chunk(
          recordsFields.map((fields) => ({ fields })),
          MAX_RECORDS_PER_REQUEST,
        )) {
          await tablesV2Api.insertRecords({
            tableExternalId,
            request: { records, typecast: true },
          });
        }
      },
      onSuccess: () =>
        queryClient
          .invalidateQueries({
            queryKey: tablesV2QueryKeys.records({ tableExternalId }),
          })
          .catch(() => undefined),
      onError: () => internalErrorToast(),
    });
  },

  useDeleteRecords: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async (recordIds: string[]) => {
        for (const ids of chunk(recordIds, MAX_RECORDS_PER_REQUEST)) {
          await tablesV2Api.deleteRecords({
            tableExternalId,
            request: { ids },
          });
        }
      },
      onMutate: (recordIds) => {
        const deletedRecordIds = new Set(recordIds);
        queryClient.setQueriesData<RecordPages>(
          { queryKey: recordsKey },
          (recordPages) =>
            recordPages
              ? filterOutRecords({ recordPages, recordIds: deletedRecordIds })
              : recordPages,
        );
      },
      onError: () => {
        internalErrorToast();
        queryClient
          .invalidateQueries({ queryKey: recordsKey })
          .catch(() => undefined);
      },
    });
  },

  useAddedRecords: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const queryKey = tablesV2QueryKeys.addedRecords({ tableExternalId });
    return useQuery({
      queryKey,
      queryFn: () =>
        queryClient.getQueryData<RecordPages>(queryKey) ?? EMPTY_RECORD_PAGES,
      initialData: EMPTY_RECORD_PAGES,
      staleTime: Infinity,
    }).data;
  },

  useKeepAddedRecords: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const queryKey = tablesV2QueryKeys.addedRecords({ tableExternalId });
    return (records: TableV2Record[]) =>
      queryClient.setQueryData<RecordPages>(queryKey, (recordPages) =>
        withRecordsAtEnd({
          recordPages: recordPages ?? EMPTY_RECORD_PAGES,
          records,
        }),
      );
  },

  useSaveCellChanges: ({
    tableExternalId,
    sort,
    filters,
    fields,
  }: SaveCellsRef) => {
    const queryClient = useQueryClient();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
    const viewRecordsKey = tablesV2QueryKeys.viewRecords({
      tableExternalId,
      sort,
      filters,
    });
    const sortedFieldIds = new Set(sort.map((key) => key.fieldExternalId));
    const viewFieldIds = new Set([
      ...sortedFieldIds,
      ...(isNil(filters) ? [] : tableV2FilterGroup.conditionsOf(filters)).map(
        (condition) => condition.fieldExternalId,
      ),
    ]);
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
        if (recordIdsChangedIn({ changes, fieldIds: viewFieldIds }).size > 0) {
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
          recordIdsChangedIn({ changes, fieldIds: viewFieldIds }).size > 0
        ) {
          queryClient
            .invalidateQueries({ queryKey: viewRecordsKey })
            .catch(() => undefined);
        }
      },
    });
  },
};

function withRecordsAtEnd({
  recordPages,
  records,
}: {
  recordPages: RecordPages;
  records: TableV2Record[];
}): RecordPages {
  const lastIndex = recordPages.pages.length - 1;
  return {
    ...recordPages,
    pages: recordPages.pages.map((page, index) =>
      index === lastIndex
        ? { ...page, data: [...page.data, ...records] }
        : page,
    ),
  };
}

function filterOutRecords({
  recordPages,
  recordIds,
}: {
  recordPages: RecordPages;
  recordIds: Set<string>;
}): RecordPages {
  return {
    ...recordPages,
    pages: recordPages.pages.map((page) => ({
      ...page,
      data: page.data.filter((record) => !recordIds.has(record.id)),
    })),
  };
}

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
const EMPTY_RECORD_PAGES: RecordPages = {
  pages: [{ data: [], next: null, previous: null }],
  pageParams: [undefined],
};
const MAX_RECORDS_PER_REQUEST = 200;

type SaveCellsRef = RecordsRef & {
  fields: TableV2FieldResponse[];
};

type RecordPages = InfiniteData<SeekPage<TableV2Record>>;

type UpdatedRecord = {
  id: string;
  fields: Record<string, unknown>;
};
