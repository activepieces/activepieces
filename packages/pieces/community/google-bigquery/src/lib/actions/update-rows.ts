import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  bigQueryAuth,
  BigQueryAuthValue,
  getAccessToken,
  runDmlQuery,
  projectIdProp,
  datasetIdProp,
  tableIdProp,
} from '../common';

export const updateRowsAction = createAction({
  auth: bigQueryAuth,
  name: 'update_rows',
  classification: 'WRITE',
  displayName: 'Update Rows',
  description:
    'Updates one or more existing rows in a BigQuery table using SQL SET and WHERE expressions.',
  audience: 'both',
  aiMetadata: {
    description:
      'Updates rows in a BigQuery table by running an UPDATE DML statement, applying a comma-separated SET assignment to every row matching a WHERE condition (supply both as raw SQL fragments without the SET/WHERE keywords). Use it to change column values on existing records. Mutates state on each run, so it is not safe to assume idempotency — assignments to fixed literal values repeat harmlessly, but relative expressions (e.g. incrementing a counter) compound on every call.',
    idempotent: false,
  },
  props: {
    project_id: projectIdProp,
    dataset_id: datasetIdProp,
    table_id: tableIdProp,
    where_clause: Property.LongText({
      displayName: 'WHERE Clause',
      description: 'SQL condition, without the WHERE keyword.',
      placeholder: "id = 'abc123'",
      required: true,
    }),
    changes_info: Property.MarkDown({
      value: 'Every row that matches the condition gets these changes.',
      variant: MarkdownVariant.INFO,
    }),
    set_expression: Property.LongText({
      displayName: 'SET Expression',
      description:
        'Column = value pairs, comma-separated, without the SET keyword.',
      placeholder: "status = 'active', updated_at = CURRENT_TIMESTAMP()",
      required: true,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      description:
        'Where the dataset lives. Empty: detected from the tables used.',
      placeholder: 'US',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'table',
      display: 'section',
      label: 'Table',
      icon: 'file',
      props: ['project_id', 'dataset_id', 'table_id'],
    },
    {
      key: 'rows',
      display: 'section',
      label: 'Rows to Update',
      icon: 'filter',
      props: ['where_clause'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['changes_info', 'set_expression'],
    },
  ],
  async run(context) {
    const {
      project_id,
      dataset_id,
      table_id,
      set_expression,
      where_clause,
      location,
    } = context.propsValue;
    const token = await getAccessToken(context.auth as BigQueryAuthValue);

    const fullTable = `\`${project_id}.${dataset_id}.${table_id}\``;
    const query = `UPDATE ${fullTable} SET ${set_expression} WHERE ${where_clause}`;

    const result = await runDmlQuery(
      token,
      project_id as string,
      query,
      (location as string) ?? undefined
    );

    return {
      success: true,
      rows_updated: result.updatedRowCount,
      job_id: result.jobId,
    };
  },
});
