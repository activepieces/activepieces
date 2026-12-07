import { TableV2SortKey } from '@activepieces/shared';

export const tablesV2QueryKeys = {
  table: ({ tableExternalId }: TableRef) => ['tables-v2', tableExternalId],
  fields: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'records',
  ],
  viewRecords: ({ tableExternalId, sort }: RecordsRef) => [
    'tables-v2',
    tableExternalId,
    'records',
    { sort },
  ],
  pendingChangesQueueId: ({ tableExternalId }: TableRef) =>
    `tables-v2-pending-changes-${tableExternalId}`,
  saveCells: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'save-cells',
  ],
};

export type TableRef = {
  tableExternalId: string;
};

export type RecordsRef = TableRef & {
  sort: TableV2SortKey[];
};
