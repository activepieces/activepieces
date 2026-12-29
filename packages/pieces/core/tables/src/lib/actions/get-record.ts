import { createAction, PieceAuth } from '@activepieces/pieces-framework';
import { tablesCommon } from '../common';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { PopulatedRecord } from '@activepieces/pieces-framework';
import { getRecordActionOutputSchema } from '../output-schemas';

export const getRecord = createAction({
  audience: 'both',
  name: 'tables-get-record',
  classification: 'READ',
  displayName: 'Get Record',
  description: 'Get a single record by its ID.',
  aiMetadata: { description: 'Fetches one Activepieces Table record by its record ID and returns its cell values. Pick this when the exact record ID is already in hand, for example from a table trigger payload or an earlier Find Records step; use Find Records to look rows up by column value instead. Requires both the table ID and the record ID, and cannot search by column content; read-only and idempotent.', idempotent: true },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Record to get',
      icon: 'tag',
      props: ['table_id', 'record_id'],
    },
  ],
  props: {
    table_id: tablesCommon.table_id,
    record_id: tablesCommon.record_id,
  },
  outputSchema: getRecordActionOutputSchema,
  async run(context) {
    const { table_id: tableExternalId, record_id } = context.propsValue;
    const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/records/${tablesCommon.recordIdPathSegment(record_id)}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
      retries: 5,
    });

    const record = response.body as PopulatedRecord;
    if (record.tableId !== tableId) {
      throw new Error(`Record ${JSON.stringify(record_id)} was not found in the selected table.`);
    }
    return tablesCommon.formatRecord(record);
  },
});
