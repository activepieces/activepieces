import { TableV2FilterGroup, TableV2SortKey } from '@activepieces/shared';

import { authenticationSession } from '@/lib/authentication-session';

export const tablesV2QueryKeys = {
  table: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
  ],
  fields: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'records',
  ],
  viewRecords: ({ tableExternalId, sort, filters }: ViewQueryParams) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'records',
    { sort, filters },
  ],
  viewRecordCount: ({
    tableExternalId,
    filters,
  }: Omit<ViewQueryParams, 'sort'>) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'record-count',
    { filters },
  ],
  pendingChanges: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'pending-changes',
  ],
  pendingChangesMutationOptions: ({
    tableExternalId,
  }: {
    tableExternalId: string;
  }) => ({
    scope: {
      id: `tables-v2-pending-changes-${authenticationSession.getProjectId()}-${tableExternalId}`,
    },
    mutationKey: [
      'tables-v2',
      authenticationSession.getProjectId(),
      tableExternalId,
      'pending-changes',
    ],
  }),
  saveCells: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'pending-changes',
    'save-cells',
  ],
  moveField: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    authenticationSession.getProjectId(),
    tableExternalId,
    'pending-changes',
    'move-field',
  ],
};

export type ViewQueryParams = {
  tableExternalId: string;
  sort: TableV2SortKey[];
  filters: TableV2FilterGroup | undefined;
};
