import { ErrorCode, Permission } from '@activepieces/core-utils';
import { TableV2FieldResponse } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { functionalUpdate, SortingState, Updater } from '@tanstack/react-table';
import { useSearchParams } from 'react-router-dom';

import { useAuthorization } from '@/hooks/authorization-hooks';
import { api } from '@/lib/api';

import { tablesV2Api } from '../api/tables-v2-api';
import { TableV2ViewFilter, TableV2ViewFilters } from '../lib/table-v2-filters';
import { tableV2ViewState } from '../lib/table-v2-view-state';
import { tablesV2QueryKeys, TableRef } from '../lib/tables-v2-query-keys';

import { tablesV2UiHooks } from './tables-v2-ui-hooks';

export const tablesV2Hooks = {
  useCanEditTable: () => useAuthorization().checkAccess(Permission.WRITE_TABLE),

  useTable: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useFields: ({
    tableExternalId,
    refetchOnMount = 'always',
  }: TableRef & { refetchOnMount?: boolean | 'always' }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount,
      retry: retryUnlessTableNotFound,
    }),

  useView: ({
    tableExternalId,
    fields,
  }: TableRef & { fields: TableV2FieldResponse[] }) => {
    const [searchParams, setSearchParams] = useSearchParams();
    const fieldIds = fields.map((field) => field.externalId);
    const { filters, updateFilters } = tablesV2UiHooks.useFilters({
      tableExternalId,
    });
    return {
      sorting: tableV2ViewState.readSorting({ searchParams, fieldIds }),
      filters: filters.simple,
      advancedFilter: filters.advanced,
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
      setFilters: (simple: TableV2ViewFilter[]) =>
        updateFilters((current) => ({ ...current, simple })),
      setViewFilters: (viewFilters: TableV2ViewFilters) =>
        updateFilters(() => viewFilters),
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
