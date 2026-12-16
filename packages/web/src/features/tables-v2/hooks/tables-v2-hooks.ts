import { ErrorCode, Permission } from '@activepieces/core-utils';
import { TableV2FieldResponse } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';

import { useAuthorization } from '@/hooks/authorization-hooks';
import { api } from '@/lib/api';

import { tablesV2Api } from '../api/tables-v2-api';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

const MAX_QUERY_RETRIES = 3;

function retryUnlessTableNotFound(failureCount: number, error: Error) {
  return (
    !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
    failureCount < MAX_QUERY_RETRIES
  );
}

export const tablesV2Hooks = {
  useCanEditTable: () => useAuthorization().checkAccess(Permission.WRITE_TABLE),

  useTable: ({ tableExternalId }: { tableExternalId: string }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useFields: <TSelected = TableV2FieldResponse[]>({
    tableExternalId,
    refetchOnMount = 'always',
    select,
  }: {
    tableExternalId: string;
    refetchOnMount?: boolean | 'always';
    select?: (fields: TableV2FieldResponse[]) => TSelected;
  }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount,
      retry: retryUnlessTableNotFound,
      select,
    }),
};
