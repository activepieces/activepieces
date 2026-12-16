import { HttpMethod } from '@activepieces/pieces-common';
import { chunk, createAction, PieceAuth, Property, TABLE_V2_RECORD_LIMITS } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { TablesV2Retry } from '../common/types';

export const deleteRecords = createAction({
  audience: 'both',
  name: 'delete_records',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Records',
  description: 'Delete records by their IDs.',
  aiMetadata: {
    description:
      'Deletes records of an Activepieces Table by record id. Ids that do not exist are skipped, so a retry is safe. Sends at most 200 ids per request, one request after another. Use Clear Table to delete every record.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    ids: Property.Array({
      displayName: 'Record IDs',
      description: 'The IDs of the records to delete. Usually from a Find Records step.',
      required: true,
    }),
  },
  async run({ propsValue, server }) {
    const ids = propsValue.ids.map((id) => String(id));
    const deleted: { id: string; deleted: true }[] = [];
    for (const batch of chunk(ids, TABLE_V2_RECORD_LIMITS.maxPerRequest)) {
      const response = await tablesV2Client.send<{ records: { id: string; deleted: true }[] }>({
        server,
        method: HttpMethod.DELETE,
        path: `/${encodeURIComponent(propsValue.tableExternalId)}/records`,
        body: { ids: batch },
        retry: TablesV2Retry.BUSY_ONLY,
      });
      deleted.push(...response.records);
    }
    return deleted;
  },
});
