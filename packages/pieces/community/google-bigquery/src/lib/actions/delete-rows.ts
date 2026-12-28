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

export const deleteRowsAction = createAction({
  auth: bigQueryAuth,
  name: 'delete_rows',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Rows',
  description:
    'Deletes one or more rows from a BigQuery table using a SQL WHERE condition.',
  audience: 'both',
  aiMetadata: {
    description:
      'Deletes every row matching a SQL WHERE condition from a BigQuery table by running a DELETE DML statement (supply only the condition body, without the WHERE keyword). Use it to remove records that meet a filter. Effectively idempotent on the same data — a repeat matches no remaining rows — but it is a destructive mutation, so an overly broad condition can remove far more than intended.',
    idempotent: false,
  },
  props: {
    project_id: projectIdProp,
    dataset_id: datasetIdProp,
    table_id: tableIdProp,
    delete_warning: Property.MarkDown({
      value:
        'Deletes every row that matches the condition, with no confirmation step.',
      variant: MarkdownVariant.WARNING,
    }),
    where_clause: Property.LongText({
      displayName: 'WHERE Clause',
      description: 'SQL condition, without the WHERE keyword.',
      placeholder: "status = 'inactive' AND created_at < '2024-01-01'",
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
      label: 'Rows to Delete',
      icon: 'trash',
      props: ['delete_warning', 'where_clause'],
    },
  ],
  async run(context) {
    const { project_id, dataset_id, table_id, where_clause, location } =
      context.propsValue;
    const token = await getAccessToken(context.auth as BigQueryAuthValue);

    const fullTable = `\`${project_id}.${dataset_id}.${table_id}\``;
    const query = `DELETE FROM ${fullTable} WHERE ${where_clause}`;

    const result = await runDmlQuery(
      token,
      project_id as string,
      query,
      (location as string) ?? undefined
    );

    return {
      success: true,
      rows_deleted: result.deletedRowCount,
      job_id: result.jobId,
    };
  },
});
