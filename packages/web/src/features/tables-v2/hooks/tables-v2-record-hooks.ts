import { chunk, SeekPage } from '@activepieces/core-utils';
import { isNil, tableV2FilterGroup, TableV2Record } from '@activepieces/shared';
import {
  keepPreviousData,
  QueryClient,
  QueryKey,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useRef } from 'react';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';

import { tablesV2Api } from '../api/tables-v2-api';
import { RecordPages, tableV2RecordPages } from '../lib/table-v2-record-pages';
import { tableV2SaveErrors } from '../lib/table-v2-save-errors';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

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
      },
    });
  },
};
