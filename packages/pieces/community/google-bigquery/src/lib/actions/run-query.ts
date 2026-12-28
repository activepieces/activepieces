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
  projectIdProp,
  waitForJobResults,
} from '../common';

interface QueryResponse {
  jobComplete: boolean;
  schema?: { fields: BQField[] };
  rows?: BQRow[];
  pageToken?: string;
  totalRows?: string;
  totalBytesProcessed?: string;
  cacheHit?: boolean;
  jobReference: { projectId: string; jobId: string; location?: string };
}

export const runQueryAction = createAction({
  auth: bigQueryAuth,
  name: 'run_query',
  classification: 'WRITE',
  displayName: 'Run a Query',
  description:
    'Execute a SQL query on BigQuery and return the results as flat rows',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs an arbitrary standard-SQL (or legacy-SQL) statement against BigQuery in a given project and returns the result rows, paginating up to the max-rows cap. Use it for any ad-hoc read or aggregation when no purpose-built action fits, or when you need full SQL control. Note that BigQuery SQL is not limited to reads — a DML/DDL statement passed here will mutate data — so idempotency depends on the query you supply; a plain SELECT is safe to repeat.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'query',
      display: 'section',
      label: 'Query',
      icon: 'code',
      props: ['project_id', 'query'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['max_results'],
    },
  ],
  props: {
    project_id: projectIdProp,
    query: Property.LongText({
      displayName: 'SQL Query',
      description: 'Standard SQL. Name tables as dataset.table.',
      placeholder: 'SELECT name, total FROM my_dataset.orders LIMIT 100',
      required: true,
    }),
    max_results: Property.Number({
      displayName: 'Max Rows',
      description: 'Up to 10,000 rows; 1,000 when empty.',
      required: false,
      defaultValue: 1000,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      description:
        'Where the dataset lives. Empty: detected from the tables used.',
      placeholder: 'US',
      required: false,
      advanced: true,
    }),
    use_legacy_sql: Property.Checkbox({
      displayName: 'Use Legacy SQL',
      description: 'Only for queries written in legacy SQL.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { project_id, query, max_results, location, use_legacy_sql } =
      context.propsValue;
    const limit = Math.min((max_results as number) ?? 1000, 10000);
    const token = await getAccessToken(context.auth as BigQueryAuthValue);

    // Submit synchronous query (waits up to 10 seconds before returning)
    const initialResponse = await httpClient.sendRequest<QueryResponse>({
      method: HttpMethod.POST,
      url: `${BASE_URL}/projects/${project_id}/queries`,
      headers: { Authorization: `Bearer ${token}` },
      body: {
        query,
        useLegacySql: use_legacy_sql ?? false,
        maxResults: Math.min(limit, 1000),
        timeoutMs: 10000,
        ...(location ? { location } : {}),
      },
    });

    const jobLocation = location || initialResponse.body.jobReference.location;

    let result = initialResponse.body;
    let schema: BQField[] = result.schema?.fields ?? [];

    // If job is still running, poll until it completes
    if (!result.jobComplete) {
      const jobId = result.jobReference.jobId;
      const polled = await waitForJobResults(
        token,
        project_id as string,
        jobId,
        jobLocation
      );
      result = {
        ...polled,
        jobReference: { projectId: project_id as string, jobId },
      };
      schema = polled.schema?.fields ?? schema;
    }

    // Collect all rows, paginating if needed
    const allRows: BQRow[] = [...(result.rows ?? [])];
    let pageToken = result.pageToken;

    while (pageToken && allRows.length < limit) {
      const remaining = limit - allRows.length;
      const pageResponse = await httpClient.sendRequest<QueryResponse>({
        method: HttpMethod.GET,
        url: `${BASE_URL}/projects/${project_id}/queries/${result.jobReference.jobId}`,
        headers: { Authorization: `Bearer ${token}` },
        queryParams: {
          pageToken,
          maxResults: String(Math.min(remaining, 1000)),
          ...(jobLocation ? { location: jobLocation } : {}),
        },
      });
      allRows.push(...(pageResponse.body.rows ?? []));
      pageToken = pageResponse.body.pageToken;
    }

    const rows = bigQueryRowsToFlat(schema, allRows.slice(0, limit));

    return {
      rows,
      row_count: rows.length,
      total_rows: parseInt(result.totalRows ?? '0', 10),
      bytes_processed: result.totalBytesProcessed ?? '0',
      job_id: result.jobReference?.jobId ?? null,
      cache_hit: result.cacheHit ?? false,
    };
  },
});
