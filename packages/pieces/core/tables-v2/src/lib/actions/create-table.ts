import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, FieldType, isObject, PieceAuth, Property, TableV2 } from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { TablesV2Retry } from '../common/types';

export const createTable = createAction({
  audience: 'both',
  name: 'create_table',
  classification: 'WRITE',
  displayName: 'Create Table',
  description: 'Create a table, with the Fields you list.',
  aiMetadata: {
    description:
      'Creates a new Activepieces Table with the listed Fields, in order. The Table and its Fields are made together, or not at all. Use it when a flow needs a new table; to add records to an existing table use Create Records. Each call creates a new table, so a retry makes a second one.',
    idempotent: false,
  },
  auth: PieceAuth.None(),
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      required: true,
    }),
    fields: Property.Array({
      displayName: 'Fields',
      description: 'The Fields of the new table. You can add more later in the table.',
      required: false,
      properties: {
        name: Property.ShortText({ displayName: 'Name', required: true }),
        type: Property.StaticDropdown({
          displayName: 'Type',
          required: true,
          defaultValue: FieldType.TEXT,
          options: {
            options: [
              { label: 'Text', value: FieldType.TEXT },
              { label: 'Number', value: FieldType.NUMBER },
              { label: 'Date', value: FieldType.DATE },
              { label: 'Date and time', value: FieldType.DATETIME },
              { label: 'Dropdown', value: FieldType.STATIC_DROPDOWN },
            ],
          },
        }),
        options: Property.ShortText({
          displayName: 'Dropdown Options',
          description: 'For a Dropdown Field: the options, separated by commas.',
          required: false,
        }),
      },
    }),
  },
  async run({ propsValue, server }) {
    const table = await tablesV2Client.send<TableV2>({
      server,
      method: HttpMethod.POST,
      path: '',
      body: {
        name: propsValue.name,
        fields: (propsValue.fields ?? []).map((fieldInput, index) => convertFieldInputToFieldRequest({ fieldInput, index })),
      },
      retry: TablesV2Retry.BUSY_ONLY,
    });
    const fields = await tablesV2Client.listFields({ server, tableExternalId: table.externalId });
    return {
      id: table.id,
      externalId: table.externalId,
      name: table.name,
      fields: fields.map((field) => ({ externalId: field.externalId, name: field.name, type: field.type })),
    };
  },
});

function convertFieldInputToFieldRequest({ fieldInput, index }: { fieldInput: unknown; index: number }): Record<string, unknown> {
  if (!isObject(fieldInput) || typeof fieldInput['name'] !== 'string' || typeof fieldInput['type'] !== 'string') {
    throw new Error(`Field ${index + 1} needs a name and a type.`);
  }
  if (fieldInput['type'] !== FieldType.STATIC_DROPDOWN) {
    return { name: fieldInput['name'], type: fieldInput['type'] };
  }
  const options = typeof fieldInput['options'] === 'string' ? fieldInput['options'].split(',').map((option) => option.trim()).filter((option) => option.length > 0) : [];
  return { name: fieldInput['name'], type: fieldInput['type'], settings: { options } };
}
