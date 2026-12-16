import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, DynamicPropsValue, PieceAuth, Property, TableV2Record } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';
import { TablesV2InputMode, TablesV2Retry } from '../common/types';

export const createRecords = createAction({
  audience: 'both',
  name: 'create_records',
  classification: 'WRITE',
  displayName: 'Create Records',
  description: 'Add one record, or up to 200 records as JSON.',
  aiMetadata: {
    description:
      'Adds records to an Activepieces Table: one record from the per-Field inputs, or up to 200 records from a JSON list whose keys are Field external ids or exact Field names. A key that is not a Field fails the step. For more than 200 records, split the list with Data Mapper Split List into Batches and loop. Each call adds new records, so a retry adds them again.',
    idempotent: false,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    inputMode: tablesV2Props.inputMode,
    values: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Values',
      required: true,
      refreshers: ['tableExternalId', 'inputMode'],
      props: async (propsValue, context): Promise<DynamicPropsValue> => {
        if (propsValue['inputMode'] === TablesV2InputMode.JSON) {
          return {
            records: Property.Json({
              displayName: 'Records',
              description: 'A list of up to 200 records. Each record is an object of Field external id or exact Field name to value.',
              required: true,
              defaultValue: [{}],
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
    const { tableExternalId, inputMode } = propsValue;
    const values = propsValue.values ?? {};
    const fields = await tablesV2Client.listFields({ server, tableExternalId });
    const records = inputMode === TablesV2InputMode.JSON
      ? tablesV2Records.parseRecordsJson({ json: values['records'], fields })
      : [tablesV2Records.pickFilledValues({ fields, values })];
    const response = await tablesV2Client.send<{ records: TableV2Record[] }>({
      server,
      method: HttpMethod.POST,
      path: `/${encodeURIComponent(tableExternalId)}/records`,
      body: { records: records.map((recordFields) => ({ fields: recordFields })), typecast: propsValue.typecast ?? true },
      retry: TablesV2Retry.BUSY_ONLY,
    });
    return response.records.map((record) => tablesV2Records.formatRecord({ record, fields }));
  },
});
