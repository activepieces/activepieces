import { apId, chunk, SeekPage } from '@activepieces/core-utils';
import {
  isNil,
  tableV2FilterGroup,
  TableV2FilterGroup,
  TableV2Record,
} from '@activepieces/shared';
import {
  keepPreviousData,
  QueryClient,
  QueryKey,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useRef } from 'react';
import { toast } from 'sonner';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';
import { internalErrorToast } from '@/components/ui/sonner';

import { RecordDraft, tablesV2Api } from '../api/tables-v2-api';
import { tableV2GridRows } from '../lib/table-v2-grid-rows';
import { RecordPages, tableV2RecordPages } from '../lib/table-v2-record-pages';
import { tableV2SaveErrors } from '../lib/table-v2-save-errors';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { tablesV2Hooks } from './tables-v2-hooks';
import { tablesV2UiHooks } from './tables-v2-ui-hooks';

const RECORDS_PAGE_SIZE = 200;
const MAX_RECORDS_PER_REQUEST = 200;

function waitForPendingChanges({
  queryClient,
  tableExternalId,
  signal,
}: {
  tableExternalId: string;
  queryClient: QueryClient;
  signal: AbortSignal;
}): Promise<void> {
  const mutationKey = tablesV2QueryKeys.pendingChanges({ tableExternalId });
  const hasPendingChanges = () => queryClient.isMutating({ mutationKey }) > 0;
  if (!hasPendingChanges()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const stopWaiting = () => {
      unsubscribe();
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      stopWaiting();
      reject(signal.reason);
    };
    const unsubscribe = queryClient.getMutationCache().subscribe(() => {
      if (!hasPendingChanges()) {
        stopWaiting();
        resolve();
      }
    });
    signal.addEventListener('abort', onAbort);
  });
}

function refreshRecordCount({
  queryClient,
  tableExternalId,
  filters,
}: {
  tableExternalId: string;
  filters: TableV2FilterGroup | undefined;
  queryClient: QueryClient;
}): void {
  queryClient
    .invalidateQueries({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      exact: true,
    })
    .catch(() => undefined);
  queryClient
    .invalidateQueries({
      queryKey: tablesV2QueryKeys.viewRecordCount({ tableExternalId, filters }),
    })
    .catch(() => undefined);
}

async function restartRunningReloads({
  queryClient,
  tableExternalId,
}: {
  tableExternalId: string;
  queryClient: QueryClient;
}): Promise<void> {
  const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
  if (queryClient.isFetching({ queryKey: recordsKey }) === 0) {
    return;
  }
  const shownRecordPages = queryClient
    .getQueryCache()
    .findAll({ queryKey: recordsKey, fetchStatus: 'fetching' })
    .map((query) => ({ queryKey: query.queryKey, data: query.state.data }));
  await queryClient.cancelQueries({ queryKey: recordsKey });
  shownRecordPages.forEach(({ queryKey, data }) => {
    if (!isNil(data)) {
      queryClient.setQueryData(queryKey, data);
    }
  });
  queryClient
    .refetchQueries({ queryKey: recordsKey, type: 'active' })
    .catch(() => undefined);
}

export const tablesV2RecordHooks = {
  useViewRecordCount: (): number | null => {
    const { tableExternalId, filters } =
      tablesV2UiHooks.useViewSortAndFilters();
    const { data: table } = tablesV2Hooks.useTable({ tableExternalId });
    const { data: filteredCount } = useQuery({
      queryKey: tablesV2QueryKeys.viewRecordCount({ tableExternalId, filters }),
      queryFn: () =>
        tablesV2Api.countRecords({ tableExternalId, request: { filters } }),
      enabled: !isNil(filters),
      placeholderData: keepPreviousData,
    });
    if (isNil(filters)) {
      return table?.recordCount ?? null;
    }
    return filteredCount?.count ?? null;
  },
  useRecordPages: () => {
    const queryClient = useQueryClient();
    const { tableExternalId, sort, filters } =
      tablesV2UiHooks.useViewSortAndFilters();
    return useInfiniteQuery<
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
      queryFn: async ({ pageParam, signal }) => {
        await waitForPendingChanges({ queryClient, tableExternalId, signal });
        return tablesV2Api.listRecords({
          tableExternalId,
          request: {
            limit: RECORDS_PAGE_SIZE,
            cursor: pageParam,
            sort: sort.length > 0 ? sort : undefined,
            filters,
          },
        });
      },
      placeholderData: keepPreviousData,
      refetchOnMount: 'always',
      refetchOnWindowFocus: false,
    });
  },

  useInsertRecords: () => {
    const queryClient = useQueryClient();
    const { tableExternalId, filters } =
      tablesV2UiHooks.useViewSortAndFilters();
    return useMutation({
      ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
      mutationFn: async (
        recordDrafts: RecordDraft[],
      ): Promise<TableV2Record[]> => {
        const insertedRecords: TableV2Record[] = [];
        for (const records of chunk(recordDrafts, MAX_RECORDS_PER_REQUEST)) {
          const response = await tablesV2Api.insertRecords({
            tableExternalId,
            request: { records, typecast: true },
          });
          insertedRecords.push(...response.records);
        }
        return insertedRecords;
      },
      onMutate: () => restartRunningReloads({ queryClient, tableExternalId }),
      onSuccess: () =>
        refreshRecordCount({ queryClient, tableExternalId, filters }),
      onError: (_error, recordDrafts) => {
        internalErrorToast();
        const recordIds = new Set(
          recordDrafts.flatMap((draft) => (isNil(draft.id) ? [] : [draft.id])),
        );
        queryClient.setQueriesData<RecordPages>(
          { queryKey: tablesV2QueryKeys.records({ tableExternalId }) },
          (recordPages) =>
            recordPages
              ? tableV2RecordPages.filterOutRecords({ recordPages, recordIds })
              : recordPages,
        );
      },
    });
  },

  useInsertRecordsShownAtOnceInGrid: () => {
    const queryClient = useQueryClient();
    const viewRecordsQueryKey = tablesV2QueryKeys.viewRecords(
      tablesV2UiHooks.useViewSortAndFilters(),
    );
    const fields = tablesV2UiHooks.useLoadedFields();
    const { mutate: insertRecords } = tablesV2RecordHooks.useInsertRecords();
    return ({
      count,
      filledFields,
    }: {
      count: number;
      filledFields: Record<string, unknown>;
    }): TableV2Record[] => {
      const now = new Date().toISOString();
      const shownFields = Object.fromEntries(
        fields.map((field) => [
          field.externalId,
          tableV2GridRows.parseCellValueForGrid({
            field,
            value: filledFields[field.externalId],
          }),
        ]),
      );
      const records = Array.from({ length: count }, () => ({
        id: apId(),
        created: now,
        updated: now,
        fields: shownFields,
      }));
      queryClient.setQueryData<RecordPages>(
        viewRecordsQueryKey,
        (recordPages) =>
          recordPages
            ? tableV2RecordPages.appendRecordsToLastRecordPage({
                recordPages,
                records,
              })
            : recordPages,
      );
      insertRecords(
        records.map((record) => ({ id: record.id, fields: filledFields })),
      );
      return records;
    };
  },

  useRestoreRecords: () => {
    const queryClient = useQueryClient();
    const viewSortAndFilters = tablesV2UiHooks.useViewSortAndFilters();
    const { mutate: insertRecords } = tablesV2RecordHooks.useInsertRecords();
    return (recordDrafts: RecordDraft[]) =>
      insertRecords(recordDrafts, {
        onSuccess: (records) => {
          if (viewSortAndFilters.sort.length === 0) {
            toast(
              t(
                '{count, plural, =1 {Record restored. It moves to the bottom of the table.} other {Records restored. They move to the bottom of the table.}}',
                { count: records.length },
              ),
            );
          }
          queryClient
            .invalidateQueries({
              queryKey: tablesV2QueryKeys.viewRecords(viewSortAndFilters),
              exact: true,
            })
            .catch(() => undefined);
        },
      });
  },

  useDeleteRecords: () => {
    const queryClient = useQueryClient();
    const { tableExternalId, filters } =
      tablesV2UiHooks.useViewSortAndFilters();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
    return useMutation({
      ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
      mutationFn: async (recordIds: string[]) => {
        for (const ids of chunk(recordIds, MAX_RECORDS_PER_REQUEST)) {
          await tablesV2Api.deleteRecords({
            tableExternalId,
            request: { ids },
          });
        }
      },
      onMutate: async (recordIds) => {
        await restartRunningReloads({ queryClient, tableExternalId });
        const deletedRecordIds = new Set(recordIds);
        queryClient.setQueriesData<RecordPages>(
          { queryKey: recordsKey },
          (recordPages) =>
            recordPages
              ? tableV2RecordPages.filterOutRecords({
                  recordPages,
                  recordIds: deletedRecordIds,
                })
              : recordPages,
        );
      },
      onSuccess: () =>
        refreshRecordCount({ queryClient, tableExternalId, filters }),
      onError: () => {
        internalErrorToast();
        queryClient
          .invalidateQueries({ queryKey: recordsKey })
          .catch(() => undefined);
      },
    });
  },

  useSaveCellChanges: () => {
    const queryClient = useQueryClient();
    const { tableExternalId, sort, filters } =
      tablesV2UiHooks.useViewSortAndFilters();
    const fields = tablesV2UiHooks.useLoadedFields();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });
    const viewRecordsQueryKey = tablesV2QueryKeys.viewRecords({
      tableExternalId,
      sort,
      filters,
    });
    const sortedFieldExternalIds = new Set(
      sort.map((key) => key.fieldExternalId),
    );
    const viewFieldExternalIds = new Set([
      ...sortedFieldExternalIds,
      ...(isNil(filters) ? [] : tableV2FilterGroup.conditionsOf(filters)).map(
        (condition) => condition.fieldExternalId,
      ),
    ]);
    const mutationKey = tablesV2QueryKeys.saveCells({ tableExternalId });
    const isViewReloadNeededRef = useRef(false);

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
            ? tableV2RecordPages.applyCellChanges({
                recordPages,
                changes,
                pickValue,
              })
            : recordPages,
      );

    return useMutation({
      ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
      mutationKey,
      mutationFn: async (changes: CellChange[]) => {
        for (const records of chunk(
          tableV2RecordPages.toUpdatedRecords(changes),
          MAX_RECORDS_PER_REQUEST,
        )) {
          await tablesV2Api.updateRecords({
            tableExternalId,
            request: { records },
          });
        }
      },
      onMutate: async (changes) => {
        isViewReloadNeededRef.current ||=
          tableV2RecordPages.findChangedRecordIds({
            changes,
            fieldExternalIds: viewFieldExternalIds,
          }).size > 0;
        const editedRecordIds = tableV2RecordPages.findChangedRecordIds({
          changes,
          fieldExternalIds: sortedFieldExternalIds,
        });
        await restartRunningReloads({ queryClient, tableExternalId });
        const recordPagesBeforeEdit =
          queryClient.getQueryData<RecordPages>(viewRecordsQueryKey);
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.newValue,
        });
        if (editedRecordIds.size > 0 && recordPagesBeforeEdit) {
          queryClient.setQueryData<RecordPages>(
            viewRecordsQueryKey,
            (recordPages) =>
              recordPages
                ? tableV2RecordPages.moveEditedRecordsToSortedPlace({
                    recordPages,
                    recordPagesBeforeEdit,
                    editedRecordIds,
                    sort,
                    fields,
                  })
                : recordPages,
          );
        }
      },
      onError: (error, changes) => {
        isViewReloadNeededRef.current = true;
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.previousValue,
        });
        tableV2SaveErrors.showToast(error);
      },
      onSettled: () => {
        const isLastPendingSave = queryClient.isMutating({ mutationKey }) === 1;
        if (!isLastPendingSave || !isViewReloadNeededRef.current) {
          return;
        }
        isViewReloadNeededRef.current = false;
        queryClient
          .invalidateQueries({ queryKey: viewRecordsQueryKey })
          .catch(() => undefined);
        queryClient
          .invalidateQueries({
            queryKey: tablesV2QueryKeys.viewRecordCount({
              tableExternalId,
              filters,
            }),
          })
          .catch(() => undefined);
      },
    });
  },
};
