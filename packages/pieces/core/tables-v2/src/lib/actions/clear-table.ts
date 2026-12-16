import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, PieceAuth } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { TablesV2Retry } from '../common/types';

export const clearTable = createAction({
  audience: 'both',
  name: 'clear_table',
  classification: 'DESTRUCTIVE',
  displayName: 'Clear Table',
  description: 'Delete every record in a table, and keep the table and its Fields.',
  aiMetadata: {
    description:
      'Deletes all records of an Activepieces Table and keeps the table and its Fields. Use Delete Records to remove only some records, or Delete Table to remove the table itself. A retry clears whatever was added since.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
  },
  async run({ propsValue, server }) {
    return tablesV2Client.send<{ deletedCount: number }>({
      server,
      method: HttpMethod.POST,
      path: `/${encodeURIComponent(propsValue.tableExternalId)}/clear`,
      retry: TablesV2Retry.BUSY_ONLY,
    });
  },
});
