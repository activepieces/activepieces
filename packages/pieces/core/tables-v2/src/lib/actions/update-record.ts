import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, DynamicPropsValue, isObject, PieceAuth, Property, TableV2Record } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';
import { TablesV2FieldWithOptions, TablesV2InputMode, TablesV2Retry } from '../common/types';

export const updateRecord = createAction({
  audience: 'both',
  name: 'update_record',
  classification: 'WRITE',
  displayName: 'Update Record',
  description: 'Change the Fields you fill in. Empty inputs keep their value.',
  aiMetadata: {
    description:
      'Updates one record of an Activepieces Table by its record id. Only the Fields given are written; an empty input keeps the stored value. To empty a Field use Clear Fields. In JSON mode the keys are Field external ids or exact Field names, and a key that is not a Field fails the step. Writing the same values again is safe.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    recordId: tablesV2Props.recordId,
    inputMode: tablesV2Props.inputMode,
    values: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Values',
      required: true,
      refreshers: ['tableExternalId', 'inputMode'],
      props: async (propsValue, context): Promise<DynamicPropsValue> => {
        if (propsValue['inputMode'] === TablesV2InputMode.JSON) {
          return {
            fields: Property.Json({
              displayName: 'Fields',
              description: 'An object of Field external id or exact Field name to the new value.',
              required: true,
              defaultValue: {},
            }),
          };
        }
        const fields = await tablesV2Props.listTableFields({ server: context.server, table: propsValue['tableExternalId'] });
        return fields === null ? {} : tablesV2Props.buildAllFieldInputProps({ fields });
      },
    }),
    typecast: tablesV2Props.typecast,
  },
  async run({ propsValue, server }) {
    const { tableExternalId, recordId, inputMode } = propsValue;
    const values = propsValue.values ?? {};
    const fields = await tablesV2Client.listFields({ server, tableExternalId });
    const recordFields = inputMode === TablesV2InputMode.JSON
      ? parseFieldsJson({ json: values['fields'], fields })
      : tablesV2Records.pickFilledValues({ fields, values });
    const response = await tablesV2Client.send<{ records: TableV2Record[] }>({
      server,
      method: HttpMethod.POST,
      path: `/${encodeURIComponent(tableExternalId)}/records/update`,
      body: { records: [{ id: recordId, fields: recordFields }], typecast: propsValue.typecast ?? true },
      retry: TablesV2Retry.BUSY_ONLY,
    });
    return tablesV2Records.formatRecord({ record: response.records[0], fields });
  },
});

function parseFieldsJson({ json, fields }: { json: unknown; fields: TablesV2FieldWithOptions[] }): Record<string, unknown> {
  if (!isObject(json)) {
    throw new Error('Fields must be an object of Field external id or exact Field name to value.');
  }
  return tablesV2Records.convertKeysToExternalIds({ fields, values: json });
}
