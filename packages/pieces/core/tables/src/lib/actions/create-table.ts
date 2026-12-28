import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { apId, createAction, FieldType, PieceAuth, Property, Table } from '@activepieces/pieces-framework';
import * as z from 'zod/mini';
import { createTableActionOutputSchema } from '../output-schemas';

export const createTable = createAction({
  audience: 'both',
  name: 'tables-create-table',
  classification: 'WRITE',
  displayName: 'Create Table',
  description: 'Create a new table, optionally with fields.',
  aiMetadata: { description: 'Creates a new Activepieces Table in the current project, optionally defining its columns up front - each field takes a name plus a type code: TEXT, NUMBER, DATE, DATETIME (date & time) or STATIC_DROPDOWN (single select), with single-select choices supplied as one comma-separated string. Date and date & time both hold an ISO-8601 UTC timestamp; date & time additionally shows the time of day. Pick this when a flow needs somewhere to store data that does not exist yet. Only those five column types are supported; not idempotent, since each call creates another table and repeating it with the same name yields duplicates.', idempotent: false },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'table',
      display: 'section',
      label: 'New table',
      icon: 'file',
      props: ['name'],
    },
    {
      key: 'columns',
      display: 'section',
      label: 'Columns',
      icon: 'type',
      props: ['fields'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Table Name',
      required: true,
      placeholder: 'Customers',
    }),
    fields: Property.Array({
      displayName: 'Fields',
      description: 'The columns to create. Leave empty to create a table with no fields.',
      required: false,
      properties: {
        name: Property.ShortText({
          displayName: 'Field Name',
          required: true,
          placeholder: 'Email',
        }),
        type: Property.StaticDropdown({
          displayName: 'Type',
          required: true,
          defaultValue: FieldType.TEXT,
          options: {
            options: [
              { label: 'Text', value: FieldType.TEXT },
              { label: 'Number', value: FieldType.NUMBER },
              { label: 'Date', value: FieldType.DATE },
              { label: 'Date & Time', value: FieldType.DATETIME },
              { label: 'Single Select', value: FieldType.STATIC_DROPDOWN },
            ],
          },
        }),
        options: Property.ShortText({
          displayName: 'Options',
          description: 'Only used when Type is Single Select.',
          required: false,
          placeholder: 'Low, Medium, High',
        }),
      },
    }),
  },
  outputSchema: createTableActionOutputSchema,
  async run(context) {
    const { name, fields } = context.propsValue;

    const fieldStates = (fields ?? []).map((field) => {
      const { name, type, options } = z.parse(FieldInput, withNormalizedType(field));
      return {
        name,
        type,
        externalId: apId(),
        data: type === FieldType.STATIC_DROPDOWN ? { options: parseOptions(options) } : null,
      };
    });

    const response = await httpClient.sendRequest<Table>({
      method: HttpMethod.POST,
      url: `${context.server.apiUrl}v1/tables`,
      body: {
        projectId: context.project.id,
        name,
        fields: fieldStates,
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
    });

    return {
      ...response.body,
      fields: fieldStates.map(({ name, type, externalId }) => ({ name, type, externalId })),
    };
  },
});

const FieldInput = z.object({
  name: z.string(),
  type: z.enum(FieldType),
  options: z.optional(z.string()),
});

const FIELD_TYPE_ALIASES: Record<string, FieldType> = {
  text: FieldType.TEXT,
  number: FieldType.NUMBER,
  date: FieldType.DATE,
  datetime: FieldType.DATETIME,
  dateandtime: FieldType.DATETIME,
  singleselect: FieldType.STATIC_DROPDOWN,
  staticdropdown: FieldType.STATIC_DROPDOWN,
  dropdown: FieldType.STATIC_DROPDOWN,
  select: FieldType.STATIC_DROPDOWN,
};

function withNormalizedType(field: unknown): unknown {
  if (typeof field !== 'object' || field === null || !('type' in field)) {
    return field;
  }
  return { ...field, type: normalizeFieldType(field.type) };
}

function normalizeFieldType(type: unknown): unknown {
  if (typeof type !== 'string') {
    return type;
  }
  const key = type.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
  return FIELD_TYPE_ALIASES[key] ?? type;
}

function parseOptions(options: string | undefined): { value: string }[] {
  if (!options) {
    return [];
  }
  return options
    .split(',')
    .map((option) => option.trim())
    .filter((option) => option.length > 0)
    .map((value) => ({ value }));
}
