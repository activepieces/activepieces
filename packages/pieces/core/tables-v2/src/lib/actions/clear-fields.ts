import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, DynamicPropsValue, PieceAuth, Property, TableV2Record } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';
import { TablesV2Retry } from '../common/types';

export const clearFields = createAction({
  audience: 'both',
  name: 'clear_fields',
  classification: 'WRITE',
  displayName: 'Clear Fields',
  description: 'Empty the chosen Fields of one record.',
  aiMetadata: {
    description:
      'Sets the chosen Fields of one Activepieces Table record to empty, by record id. Use it to remove values; use Update Record to change values. Clearing an empty Field again is safe.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    recordId: tablesV2Props.recordId,
    fieldsToClear: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Fields to Clear',
      required: true,
      refreshers: ['tableExternalId'],
      props: async (propsValue, context): Promise<DynamicPropsValue> => {
        const fields = await tablesV2Props.listTableFields({ server: context.server, table: propsValue['tableExternalId'] });
        if (fields === null) {
          return {};
        }
        return {
          fieldExternalIds: Property.StaticMultiSelectDropdown({
            displayName: 'Fields to Clear',
            required: true,
            options: tablesV2Props.buildFieldOptions({ fields }),
          }),
        };
      },
    }),
  },
  async run({ propsValue, server }) {
    const { tableExternalId, recordId } = propsValue;
    const selected = propsValue.fieldsToClear?.['fieldExternalIds'];
    const fieldExternalIds = Array.isArray(selected) ? selected.filter((id): id is string => typeof id === 'string') : [];
    if (fieldExternalIds.length === 0) {
      throw new Error('Choose at least one Field to clear.');
    }
    const fields = await tablesV2Client.listFields({ server, tableExternalId });
    const response = await tablesV2Client.send<{ records: TableV2Record[] }>({
      server,
      method: HttpMethod.POST,
      path: `/${encodeURIComponent(tableExternalId)}/records/update`,
      body: { records: [{ id: recordId, fields: Object.fromEntries(fieldExternalIds.map((id) => [id, null])) }] },
      retry: TablesV2Retry.BUSY_ONLY,
    });
    return tablesV2Records.formatRecord({ record: response.records[0], fields });
  },
});
