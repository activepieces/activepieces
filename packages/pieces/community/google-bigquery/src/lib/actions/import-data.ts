import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import {
  bigQueryAuth,
  BigQueryAuthValue,
  BASE_URL,
  getAccessToken,
  projectIdProp,
  datasetIdProp,
  tableIdProp,
} from '../common';

interface InsertResponse {
  insertErrors?: Array<{
    index: number;
    errors: Array<{ reason: string; location: string; message: string }>;
  }>;
}

const CHUNK_SIZE = 500; // BigQuery recommends ≤500 rows per streaming request

function parseInputData(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (typeof data === 'string') {
    const trimmed = data.trim();
    // JSON array
    if (trimmed.startsWith('['))
      return JSON.parse(trimmed) as Record<string, unknown>[];
    // Newline-delimited JSON (NDJSON)
    return trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  }
  throw new Error(
    'Data must be a JSON array or a newline-delimited JSON (NDJSON) string.'
  );
}

export const importDataAction = createAction({
  auth: bigQueryAuth,
  name: 'import_data',
  classification: 'WRITE',
  displayName: 'Import Data',
  description:
    'Imports a JSON array of rows into a BigQuery table, in chunks of 500.',
  audience: 'both',
  aiMetadata: {
    description:
      'Bulk-imports rows into a BigQuery table via streaming inserts, accepting either a JSON array of objects or a newline-delimited JSON (NDJSON) string and automatically splitting large datasets into chunks. Choose this for ingesting a large or variably-formatted dataset in one step; optional flags control whether the batch fails on bad rows or skips invalid rows / unknown fields. Not idempotent: each call appends the rows again, duplicating data if re-run.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'table',
      display: 'section',
      label: 'Table',
      icon: 'file',
      props: ['project_id', 'dataset_id', 'table_id'],
    },
  ],
  props: {
    project_id: projectIdProp,
    dataset_id: datasetIdProp,
    table_id: tableIdProp,
    data: Property.Json({
      displayName: 'Data',
      description: 'JSON array of rows, e.g. [{"name": "Alice", "age": 30}]',
      required: true,
    }),
    skip_invalid_rows: Property.Checkbox({
      displayName: 'Skip Invalid Rows',
      description: 'Insert the valid rows even when some rows are rejected.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    ignore_unknown_values: Property.Checkbox({
      displayName: 'Ignore Unknown Fields',
      description:
        'Drop fields that are not table columns instead of rejecting the row.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const {
      project_id,
      dataset_id,
      table_id,
      data,
      skip_invalid_rows,
      ignore_unknown_values,
    } = context.propsValue;

    const rows = parseInputData(data);
    if (rows.length === 0) throw new Error('Data contains no rows to import.');

    const token = await getAccessToken(context.auth as BigQueryAuthValue);
    const now = Date.now();
    let totalInserted = 0;
    let totalErrors = 0;
    const allErrors: object[] = [];

    // Split into chunks of CHUNK_SIZE
    for (let offset = 0; offset < rows.length; offset += CHUNK_SIZE) {
      const chunk = rows.slice(offset, offset + CHUNK_SIZE);
      const bqRows = chunk.map((row, i) => ({
        insertId: `${now}-${offset + i}-${Math.random()
          .toString(36)
          .slice(2, 9)}`,
        json: row,
      }));

      const response = await httpClient.sendRequest<InsertResponse>({
        method: HttpMethod.POST,
        url: `${BASE_URL}/projects/${project_id}/datasets/${dataset_id}/tables/${table_id}/insertAll`,
        headers: { Authorization: `Bearer ${token}` },
        body: {
          kind: 'bigquery#tableDataInsertAllRequest',
          skipInvalidRows: skip_invalid_rows ?? false,
          ignoreUnknownValues: ignore_unknown_values ?? false,
          rows: bqRows,
        },
      });

      const chunkErrors = response.body.insertErrors ?? [];
      if (chunkErrors.length > 0 && !(skip_invalid_rows ?? false)) {
        const first = chunkErrors[0]?.errors[0];
        throw new Error(
          `Import failed on row ${offset + (chunkErrors[0]?.index ?? 0)}: ${
            first?.message ?? 'Unknown error'
          }`
        );
      }

      totalInserted += chunk.length - chunkErrors.length;
      totalErrors += chunkErrors.length;
      allErrors.push(
        ...chunkErrors.map((e) => ({
          row_index: offset + e.index,
          first_error: e.errors[0]?.message ?? 'Unknown',
          reason: e.errors[0]?.reason ?? null,
        }))
      );
    }

    return {
      success: totalErrors === 0,
      rows_attempted: rows.length,
      rows_imported: totalInserted,
      error_count: totalErrors,
      errors: allErrors,
    };
  },
});
