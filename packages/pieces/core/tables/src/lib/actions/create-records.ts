import { createAction, DynamicPropsValue, MarkdownVariant, PieceAuth, Property } from '@activepieces/pieces-framework';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { CreateRecordsRequest, Field } from '@activepieces/pieces-framework';
import { tablesCommon } from '../common';
import { createRecordsActionOutputSchema } from '../output-schemas';

export const createRecords = createAction({
  audience: 'both',
  name: 'tables-create-records',
  classification: 'WRITE',
  displayName: 'Create Record(s)',
  description: 'Insert one or more new records into a table.',
  aiMetadata: { description: 'Inserts one or more new rows into an Activepieces Table via either a per-field form built from the columns of the selected table, or a raw JSON array of objects keyed by column name that overrides the form, for when the table is chosen dynamically at runtime. Use Update Record instead to change a row that already exists. Requires a table ID; a key that does not match a column name fails the call, and every value is validated against its column type (numbers, dates, Single Select options) before anything is written; not idempotent, since every call appends new records with new IDs.', idempotent: false },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'destination',
      display: 'section',
      label: 'Save to',
      icon: 'file',
      props: ['table_id'],
    },
    {
      key: 'records',
      display: 'section',
      label: 'New records',
      icon: 'text',
      props: ['values'],
    },
  ],
  props: {
    table_id: tablesCommon.table_id,
    values: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Values',
      description: 'One entry per record to insert.',
      required: true,
      refreshers: ['table_id'],
      props: async ({ table_id }, context): Promise<DynamicPropsValue> => {
        const tableExternalId = table_id as unknown as string;
        if ((tableExternalId ?? '').toString().trim().length === 0) {
          throw new Error('Select a table to load its fields.');
        }
        const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);
        const tableFields = await tablesCommon.getTableFields({ tableId, context });
        if (!Array.isArray(tableFields) || tableFields.length === 0) {
          return {
            markdown: Property.MarkDown({
              value: 'This table has no fields yet. Add fields to the table first.',
              variant: MarkdownVariant.INFO,
            }),
          };
        }

        return {
          values: Property.Array({
            displayName: 'Records',
            description: 'Add one or more records to insert.',
            required: true,
            properties: tablesCommon.buildFieldProperties(tableFields),
          }),
        };
      },
    }),
    records: Property.Json({
      displayName: 'Records as JSON',
      description: 'Array of objects keyed by field name. Overrides the form above.',
      required: false,
      advanced: true,
    }),
  },
  outputSchema: createRecordsActionOutputSchema,
  async run(context) {
    const { table_id: tableExternalId, values, records: rawRecords } = context.propsValue;
    const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);
    const tableFields = await tablesCommon.getTableFields({ tableId, context });

    const rawArray: unknown[] = Array.isArray(rawRecords)
      ? rawRecords
      : rawRecords != null
      ? [rawRecords]
      : [];
    const hasRawRecords = rawArray.some((row) => isRow(row) && Object.keys(row).length > 0);

    let records: CreateRecordsRequest['records'];
    if (hasRawRecords) {
      const unknownKeys = new Set<string>();
      rawArray.forEach((row, index) => {
        if (row !== null && row !== undefined && !isRow(row)) {
          throw new Error(`Record at index ${index} must be an object keyed by column name.`);
        }
        if (isRow(row)) {
          Object.keys(row).filter((key) => !tableFields.some((field) => field.name === key)).forEach((key) => unknownKeys.add(key));
        }
      });
      if (unknownKeys.size > 0) {
        throw new Error(`Unknown column(s) ${[...unknownKeys].map((key) => JSON.stringify(key)).join(', ')}. Use the column names: ${tableFields.map((field) => JSON.stringify(field.name)).join(', ')}.`);
      }
      records = toCells({ rows: rawArray.filter((row): row is Record<string, unknown> => isRow(row) && Object.keys(row).length > 0), fields: tableFields, fieldForKey: (field, name) => field.name === name });
    } else {
      const formRecords: unknown = values['values'];
      if (!Array.isArray(formRecords) || formRecords.length === 0) {
        throw new Error(
          'No records provided. Select a table and fill in the records form, or use the "Records as JSON" field to provide records as JSON.'
        );
      }
      records = toCells({ rows: formRecords.filter(isRow), fields: tableFields, fieldForKey: (field, externalId) => field.externalId === externalId });
    }
    if (records.length === 0 || records.some((cells) => cells.length === 0)) {
      throw new Error('Every record needs at least one non-empty value.');
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${context.server.apiUrl}v1/records`,
      body: {
        records,
        tableId,
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });

    return response.body.map(tablesCommon.formatRecord);
  },
});

function toCells({ rows, fields, fieldForKey }: {
  rows: Record<string, unknown>[];
  fields: Field[];
  fieldForKey: (field: Field, key: string) => boolean;
}): CreateRecordsRequest['records'] {
  return rows.map((row) => {
    const cells: { fieldId: string; value: string }[] = [];
    for (const [key, value] of Object.entries(row)) {
      const field = fields.find((candidate) => fieldForKey(candidate, key));
      if (!field) {
        if (value === null || value === undefined || value === '') {
          continue;
        }
        throw new Error(`Unknown column ${JSON.stringify(key)}. Use one of: ${fields.map((candidate) => JSON.stringify(candidate.name)).join(', ')}.`);
      }
      const parsed = tablesCommon.parseCellValue({ field, value });
      if (parsed !== undefined) {
        cells.push({ fieldId: field.id, value: parsed });
      }
    }
    return cells;
  });
}

function isRow(row: unknown): row is Record<string, unknown> {
  return typeof row === 'object' && row !== null && !Array.isArray(row);
}
