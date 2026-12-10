import {
  ApFile,
  createAction,
  InputPropertyMap,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';

import { DuckDBInstance } from '@duckdb/node-api';
import { quotedIdentifier } from '@duckdb/node-api/lib/sql';
import { parse as parseCsv } from 'csv-parse/sync';
import { stringify as stringifyCsv } from 'csv-stringify/sync';

export const createAndQueryDB = createAction({
  name: 'createAndQueryDB',
  displayName: 'Create and Query DB',
  description: 'Create DB from data and run query',
  audience: 'human',
  props: {
    markdown: Property.MarkDown({
      value: `
      **DO NOT** insert dynamic input directly into the query string. Instead, use $1, $2, $3 and add them in args for parameterized queries to prevent **SQL injection.**`,
    }),
    tables: Property.Array({
      displayName: 'Tables',
      description: 'List of tables to create in the database',
      required: true,
      properties: {
        name: Property.ShortText({
          displayName: 'Table Name',
          description: 'Name of the table to create',
          required: true,
        }),
        data: Property.Json({
          displayName: 'JSON Data',
          description:
            'Table data as a JSON array of objects. Object keys are taken as column names. Takes priority over the file below if set.',
          required: false,
          defaultValue: [],
        }),
        file: Property.File({
          displayName: 'CSV/JSON File',
          description:
            'Upload a CSV or JSON file as the table source, used only if JSON Data above is empty. Format is detected from the file extension.',
          required: false,
        }),
        schema: Property.Json({
          displayName: 'Schema in JSON format',
          description: `
Provide the schema as a JSON object. Note that only the specified columns would be loaded.
Leave empty to autodetect schema, although it is recommended to specify the schema for consistency and avoid unexpected behaviour.

A column type that doesn't match the actual shape of the row data (e.g. a STRUCT/array type for a column that's a plain string, which is always the case for CSV-sourced tables) silently loads as null instead of erroring - double check this against autodetected schema if a column is unexpectedly empty.

More information on data types and accepted values:
- https://duckdb.org/2023/03/03/json
- https://duckdb.org/docs/stable/sql/data_types/overview
          `.trim(),
          required: false,
          defaultValue: {},
        }),
        keepNestedFields: Property.Checkbox({
          displayName: 'Keep Nested Fields',
          description:
            'When off, a nested object/struct field is split into individual top-level columns (e.g. "meta": {"a":1} becomes column "a"). Turn on to keep it as a single nested column instead, queryable with dot notation (e.g. "meta.a").',
          required: false,
          defaultValue: false,
        }),
      },
    }),
    query: Property.ShortText({
      displayName: 'Query',
      description:
        'Please use $1, $2, etc. for parameterized queries to avoid SQL injection.',
      required: true,
    }),
    args: Property.Array({
      displayName: 'Arguments',
      description: 'Arguments to be used in the query',
      required: false,
    }),
    outputFormat: Property.StaticDropdown({
      displayName: 'Output Format',
      description:
        'Return rows inline, or write them to a file (best for large results).',
      required: false,
      defaultValue: 'rows',
      options: {
        options: [
          { label: 'Rows (default)', value: 'rows' },
          { label: 'JSON file', value: 'json' },
          { label: 'CSV file', value: 'csv' },
        ],
      },
    }),
    formatOptions: Property.DynamicProperties({
      displayName: 'File Options',
      required: false,
      auth: PieceAuth.None(),
      refreshers: ['outputFormat'],
      props: async (propsValue): Promise<InputPropertyMap> => {
        const format = propsValue['outputFormat'];
        switch (format) {
          case 'json':
            return {
              jsonFileName: Property.ShortText({
                displayName: 'File Name',
                description: 'Name of the file to create.',
                required: true,
                defaultValue: 'results.json',
              }),
              jsonPrettyPrint: Property.Checkbox({
                displayName: 'Pretty Print',
                description: 'Indent the JSON so it is easier to read.',
                required: false,
                defaultValue: false,
              }),
            };
          case 'csv':
            return {
              csvFileName: Property.ShortText({
                displayName: 'File Name',
                description: 'Name of the file to create.',
                required: true,
                defaultValue: 'results.csv',
              }),
              csvDelimiter: Property.StaticDropdown({
                displayName: 'Delimiter',
                description: 'The character that separates columns.',
                required: true,
                defaultValue: ',',
                options: {
                  options: [
                    { label: 'Comma', value: ',' },
                    { label: 'Tab', value: '\t' },
                  ],
                },
              }),
            };
          default:
            return {};
        }
      },
    }),
  },
  async run(context) {
    const instance = await DuckDBInstance.create(':memory:');
    const connection = await instance.connect();

    await connection.run(`
      SET enable_logging = 0;
      SET enable_external_access = false;
      SET lock_configuration = true;
    `);

    const dbTables: any[] = context.propsValue.tables ?? [];
    for (const dbTable of dbTables) {
      const tableName = quotedIdentifier(dbTable.name);
      const dbData = JSON.stringify(resolveTableRows(dbTable));
      let dbSchema = null;

      const hasSchema = dbTable.schema && Object.keys(dbTable.schema).length > 0;
      if (hasSchema) {
        dbSchema = JSON.stringify([dbTable.schema]);
      } else {
        const schemaResult = await connection.run(
          'SELECT json_structure($sourceData) AS schema',
          { sourceData: dbData }
        );

        const detectedSchema = await schemaResult.getRows();
        dbSchema = detectedSchema[0][0];
      }

      const shouldFlatten = !dbTable.keepNestedFields;
      const createTableQuery = shouldFlatten
        ? `
          CREATE TABLE ${tableName} AS
            SELECT UNNEST(JSON_TRANSFORM($sourceData, $sourceSchema), recursive := true);
        `
        : `
          CREATE TABLE ${tableName} AS
            SELECT row.* FROM (SELECT UNNEST(JSON_TRANSFORM($sourceData, $sourceSchema)) AS row) t;
        `;

      await connection.run(createTableQuery, {
        sourceData: dbData,
        sourceSchema: dbSchema,
      });
    }

    const queryArgs = context.propsValue.args ?? [];
    const formattedArgs: Record<string, any> = {};
    for (let i = 0; i < queryArgs.length; i++) {
      const idx = (i + 1).toString();
      formattedArgs[idx] = queryArgs[i];
    }

    const reader = await connection.runAndReadAll(
      context.propsValue.query,
      formattedArgs
    );

    const results = reader.getRowObjectsJson();

    connection.closeSync();

    const { outputFormat, formatOptions } = context.propsValue;
    switch (outputFormat) {
      case 'json': {
        const fileName = resolveFileName({
          value: formatOptions?.['jsonFileName'],
          fallback: 'results.json',
        });
        const indent = formatOptions?.['jsonPrettyPrint'] === true ? 2 : undefined;
        return context.files.write({
          fileName,
          data: Buffer.from(JSON.stringify(results, null, indent)),
        });
      }
      case 'csv': {
        const fileName = resolveFileName({
          value: formatOptions?.['csvFileName'],
          fallback: 'results.csv',
        });
        const delimiter = formatOptions?.['csvDelimiter'];
        return context.files.write({
          fileName,
          data: Buffer.from(
            stringifyCsv(results, {
              header: true,
              columns: reader.columnNames(),
              delimiter,
              cast: { string: escapeCsvFormula },
            })
          ),
        });
      }
      default:
        return results;
    }
  },
});

function resolveFileName({
  value,
  fallback,
}: {
  value: unknown;
  fallback: string;
}): string {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : fallback;
}

function escapeCsvFormula(value: string): string {
  if (!FORMULA_START.test(value) || NUMERIC.test(value)) {
    return value;
  }
  return `'${value}`;
}

const FORMULA_START = /^[=+\-@\t\r]/;
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function resolveTableRows(dbTable: { data?: unknown; file?: ApFile }): unknown {
  if (Array.isArray(dbTable.data) ? dbTable.data.length > 0 : dbTable.data) {
    return dbTable.data;
  }

  if (!dbTable.file) {
    return dbTable.data;
  }

  const text = dbTable.file.data.toString('utf-8');
  return dbTable.file.extension?.toLowerCase() === 'csv'
    ? parseCsv(text, {
        columns: true,
        skip_empty_lines: true,
        bom: true,
        relax_column_count: true,
      })
    : JSON.parse(text.replace(/^﻿/, ''));
}
