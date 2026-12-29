import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import {
  bigQueryAuth,
  BigQueryAuthValue,
  BASE_URL,
  BQField,
  BQRow,
  bigQueryRowsToFlat,
  getAccessToken,
  waitForJobResults,
  projectIdProp,
  datasetIdProp,
  tableIdProp,
} from '../common';

interface QueryResponse {
  jobComplete: boolean;
  schema?: { fields: BQField[] };
  rows?: BQRow[];
  jobReference: { projectId: string; jobId: string; location?: string };
}

export const findOneRowAction = createAction({
  auth: bigQueryAuth,
  name: 'find_one_row',
  classification: 'SEARCH',
  displayName: 'Find One Row',
  description:
    'Find a single row by specifying a WHERE clause and an optional ORDER BY. Returns the first matching row, or empty if none found.',
  audience: 'both',
  aiMetadata: {
    description:
      'Looks up a single row in a BigQuery table that matches a SQL WHERE condition, with an optional ORDER BY to control which row is picked when several match. Choose this for a simple keyed lookup or "does this record exist" check rather than writing a full query. Read-only and idempotent; returns the first match (or a not-found flag) without altering data.',
    idempotent: true,
  },
  props: {
    project_id: projectIdProp,
    dataset_id: datasetIdProp,
    table_id: tableIdProp,
    where_clause: Property.LongText({
      displayName: 'WHERE Clause',
      description: 'SQL condition, without the WHERE keyword.',
      placeholder: "email = 'jane@example.com'",
      required: true,
    }),
    order_by: Property.ShortText({
      displayName: 'ORDER BY',
      description: 'Decides which row comes first when several match.',
      placeholder: 'created_at DESC',
      required: false,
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
      key: 'find',
      display: 'section',
      label: 'Row to Find',
      icon: 'filter',
      props: ['where_clause', 'order_by'],
    },
  ],
  async run(context) {
    const {
      project_id,
      dataset_id,
      table_id,
      where_clause,
      order_by,
      location,
    } = context.propsValue;
    const token = await getAccessToken(context.auth as BigQueryAuthValue);

    const fullTable = `\`${project_id}.${dataset_id}.${table_id}\``;
    const orderPart = order_by ? ` ORDER BY ${order_by}` : '';
    const query = `SELECT * FROM ${fullTable} WHERE ${where_clause}${orderPart} LIMIT 1`;

    const response = await httpClient.sendRequest<QueryResponse>({
      method: HttpMethod.POST,
      url: `${BASE_URL}/projects/${project_id}/queries`,
      headers: { Authorization: `Bearer ${token}` },
      body: {
        query,
        useLegacySql: false,
        maxResults: 1,
        timeoutMs: 10000,
        ...(location ? { location } : {}),
      },
    });

    let result = response.body;
    let schema: BQField[] = result.schema?.fields ?? [];

    if (!result.jobComplete) {
      const polled = await waitForJobResults(
        token,
        project_id as string,
        result.jobReference.jobId,
        location || result.jobReference.location
      );
      result = { ...polled, jobReference: result.jobReference };
      schema = polled.schema?.fields ?? schema;
    }

    const rows = bigQueryRowsToFlat(schema, result.rows ?? []);
    const found = rows.length > 0;

    return {
      found,
      ...(found ? rows[0] : {}),
    };
  },
});
