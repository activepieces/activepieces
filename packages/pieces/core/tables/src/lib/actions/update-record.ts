import { createAction, DynamicPropsValue, MarkdownVariant, PieceAuth, Property } from '@activepieces/pieces-framework';
import { tablesCommon } from '../common';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { PopulatedRecord, UpdateRecordRequest } from '@activepieces/pieces-framework';
import { updateRecordActionOutputSchema } from '../output-schemas';

export const updateRecord = createAction({
  audience: 'both',
  name: 'tables-update-record',
  classification: 'WRITE',
  displayName: 'Update Record',
  description: 'Update values in an existing record.',
  aiMetadata: { description: 'Overwrites cell values on one existing Activepieces Table record addressed by its record ID, changing only the columns supplied - blank values are skipped and keep whatever the record already holds. Pick this to modify a known row; use Create Record(s) to insert new rows, since this action only edits a record that already exists. Requires both the table ID and the record ID, and each value is validated against the type of its column; idempotent, since re-applying the same values leaves the record unchanged.', idempotent: true },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Record to update',
      icon: 'tag',
      props: ['table_id', 'record_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['empty_fields_info', 'values'],
    },
  ],
  props: {
    table_id: tablesCommon.table_id,
    record_id: tablesCommon.record_id,
    empty_fields_info: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    values: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Values',
      description: 'Leave a field empty to keep its current value.',
      required: true,
      refreshers: ['table_id'],
      props: async ({ table_id }, context): Promise<DynamicPropsValue> => {
        const tableExternalId = table_id as unknown as string;
        if ((tableExternalId ?? '').toString().trim().length === 0) {
          throw new Error('Select a table to load its fields.');
        }
        const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);

        return tablesCommon.createFieldProperties({ tableId, context });
      },
    }),
  },
  outputSchema: updateRecordActionOutputSchema,
  async run(context) {
    const { table_id: tableExternalId, record_id, values } = context.propsValue;
    const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);

    const tableFields = await tablesCommon.getTableFields({ tableId, context });
    const cells: NonNullable<UpdateRecordRequest['cells']> = [];
    for (const [fieldExternalId, value] of Object.entries(values ?? {})) {
      if (value === null || value === undefined || value === '') {
        continue;
      }
      const field = tableFields.find((candidate) => candidate.externalId === fieldExternalId);
      if (!field) {
        throw new Error(`A mapped column (internal ID ${JSON.stringify(fieldExternalId)}) no longer exists in this table; it was deleted or recreated. Reselect the table and map the values again. Current columns: ${tableFields.map((candidate) => JSON.stringify(candidate.name)).join(', ')}.`);
      }
      const parsed = tablesCommon.parseCellValue({ field, value });
      if (parsed !== undefined) {
        cells.push({ fieldId: field.id, value: parsed });
      }
    }

    const request: UpdateRecordRequest = {
      cells,
      tableId,
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${context.server.apiUrl}v1/records/${tablesCommon.recordIdPathSegment(record_id)}`,
      body: request,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
      retries: 5,
    });

    return tablesCommon.formatRecord(response.body as PopulatedRecord);
  },
});
