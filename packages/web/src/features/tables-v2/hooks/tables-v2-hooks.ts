import { ErrorCode } from '@activepieces/core-utils';
import { TableV2FieldResponse } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { functionalUpdate, SortingState, Updater } from '@tanstack/react-table';
import { useSearchParams } from 'react-router-dom';

import { api } from '@/lib/api';

import { tablesV2Api } from '../api/tables-v2-api';
import { tableV2ViewState } from '../lib/table-v2-view-state';
import { tablesV2QueryKeys, TableRef } from '../lib/tables-v2-query-keys';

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

  useView: ({ fields }: { fields: TableV2FieldResponse[] }) => {
    const [searchParams, setSearchParams] = useSearchParams();
    const fieldIds = fields.map((field) => field.externalId);
    return {
      sorting: tableV2ViewState.readSorting({ searchParams, fieldIds }),
      setSorting: (sortingOrUpdater: Updater<SortingState>) =>
        setSearchParams(
          (current) =>
            tableV2ViewState.withSorting({
              searchParams: current,
              sorting: functionalUpdate(
                sortingOrUpdater,
                tableV2ViewState.readSorting({
                  searchParams: current,
                  fieldIds,
                }),
              ),
            }),
          { replace: true },
        ),
    };
  },
};

function retryUnlessTableNotFound(failureCount: number, error: Error) {
  return (
    !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
    failureCount < MAX_QUERY_RETRIES
  );
}

const MAX_QUERY_RETRIES = 3;
