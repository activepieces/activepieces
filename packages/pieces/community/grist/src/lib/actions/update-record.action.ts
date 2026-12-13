import { gristAuth } from '../..';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { GristAPIClient, transformTableColumnValues } from '../common/helpers';
import { gristUpdateRecordOutputSchema } from '../output-schemas';

export const gristUpdateRecordAction = createAction({
  auth: gristAuth,
  name: 'grist-update-record',
  outputSchema: gristUpdateRecordOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Record',
  description: 'Changes the values of an existing record.',
  audience: 'human',
  aiMetadata: { description: 'Updates the fields of an existing Grist record identified by its numeric Record ID in a given document/table. Use it to modify a row you already know the ID of (typically from a search or trigger). Idempotent — re-running with the same ID and values leaves the record in the same state.', idempotent: true },
  propertyGroups: [
    {
      key: 'location',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['workspace_id', 'document_id', 'table_id'],
    },
    {
      key: 'record',
      display: 'section',
      label: 'Record to Update',
      icon: 'tag',
      props: ['record_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['info', 'table_columns'],
    },
  ],
  props: {
    workspace_id: commonProps.workspace_id,
    document_id: commonProps.document_id,
    table_id: commonProps.table_id,
    record_id: Property.Number({
      displayName: 'Record ID',
      description: 'Row ID of the record, from a trigger or a Find Records step.',
      required: true,
    }),
    info: Property.MarkDown({
      value:
        'Empty fields keep their current value. Unticked toggles are set to off.',
      variant: MarkdownVariant.INFO,
    }),
    table_columns: commonProps.table_columns,
  },
  async run(context) {
    const documentId = context.propsValue.document_id;
    const tableId = context.propsValue.table_id;
    const recordId = context.propsValue.record_id;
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

    const updateRecordResponse = await client.updateRcordsInTable(
      documentId,
      tableId,
      {
        records: [{ id: recordId, fields: transformedColumnValues }],
      }
    );

    return {
      id: recordId,
      fields: transformedColumnValues,
    };
  },
});
