import { gristAuth } from '../..';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { GristAPIClient, transformTableColumnValues } from '../common/helpers';
import { gristCreateRecordOutputSchema } from '../output-schemas';

export const gristCreateRecordAction = createAction({
  auth: gristAuth,
  name: 'grist-create-record',
  outputSchema: gristCreateRecordOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Record',
  description: 'Adds a new record to a table.',
  audience: 'human',
  aiMetadata: { description: 'Adds one new row to a Grist table, mapping the values you supply onto that table\'s columns. Use it to append data to a known document/table; requires the document and table identifiers. Not idempotent — each call inserts another record even with identical input.', idempotent: false },
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['workspace_id', 'document_id', 'table_id'],
    },
    {
      key: 'values',
      display: 'section',
      label: 'New Record',
      icon: 'text',
      props: ['info', 'table_columns'],
    },
  ],
  props: {
    workspace_id: commonProps.workspace_id,
    document_id: commonProps.document_id,
    table_id: commonProps.table_id,
    info: Property.MarkDown({
      value: 'Fields left empty stay blank in the new record.',
      variant: MarkdownVariant.INFO,
    }),
    table_columns: commonProps.table_columns,
  },
  async run(context) {
    const documentId = context.propsValue.document_id;
    const tableId = context.propsValue.table_id;
    const tableColumnValues = context.propsValue.table_columns;

    const client = new GristAPIClient({
      domainUrl: context.auth.props.domain,
      apiKey: context.auth.props.apiKey,
    });

    const tableColumnSchema = await client.listTableColumns(
      documentId as string,
      tableId as string
    );

    const transformedColumnValues = transformTableColumnValues({
      tableColumnSchema,
      tableColumnValues,
    });

    const createRecordResponse = await client.addRecordsToTable(
      documentId,
      tableId,
      {
        records: [{ fields: transformedColumnValues }],
      }
    );

    return {
      id: createRecordResponse.records[0].id,
      fields: transformedColumnValues,
    };
  },
});
