import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, PieceAuth } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { TablesV2Retry } from '../common/types';

export const deleteTable = createAction({
  audience: 'both',
  name: 'delete_table',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Table',
  description: 'Delete a table and all its records.',
  aiMetadata: {
    description:
      'Deletes an Activepieces Table with all its Fields and records. Use Clear Table instead to keep the table and remove only its records. Cannot be undone from a flow; a retry after success fails because the table is gone.',
    idempotent: false,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
  },
  async run({ propsValue, server }) {
    await tablesV2Client.send({
      server,
      method: HttpMethod.DELETE,
      path: `/${encodeURIComponent(propsValue.tableExternalId)}`,
      retry: TablesV2Retry.BUSY_ONLY,
    });
    return { deleted: true, tableExternalId: propsValue.tableExternalId };
  },
});
