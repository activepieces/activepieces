import { TableV2FilterGroup, TableV2SortKey } from '@activepieces/shared';

export const tablesV2QueryKeys = {
  table: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    tableExternalId,
  ],
  fields: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    tableExternalId,
    'records',
  ],
  viewRecords: ({ tableExternalId, sort, filters }: ViewQueryParams) => [
    'tables-v2',
    tableExternalId,
    'records',
    { sort, filters },
  ],
  viewRecordCount: ({
    tableExternalId,
    filters,
  }: Omit<ViewQueryParams, 'sort'>) => [
    'tables-v2',
    tableExternalId,
    'record-count',
    { filters },
  ],
  pendingChanges: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    tableExternalId,
    'pending-changes',
  ],
  pendingChangesQueue: ({ tableExternalId }: { tableExternalId: string }) => ({
    scope: { id: `tables-v2-pending-changes-${tableExternalId}` },
    mutationKey: ['tables-v2', tableExternalId, 'pending-changes'],
  }),
  saveCells: ({ tableExternalId }: { tableExternalId: string }) => [
    'tables-v2',
    tableExternalId,
    'pending-changes',
    'save-cells',
  ],
};

export type ViewQueryParams = {
  tableExternalId: string;
  sort: TableV2SortKey[];
  filters: TableV2FilterGroup | undefined;
};
