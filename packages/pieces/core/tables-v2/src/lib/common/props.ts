import { DynamicPropsValue, FieldType, PieceAuth, Property } from '@activepieces/pieces-framework';
import { tablesV2Client } from './client';
import { TablesV2FieldWithOptions, TablesV2InputMode, TablesV2Server } from './types';

const tableExternalId = Property.Dropdown({
  auth: PieceAuth.None(),
  displayName: 'Table',
  required: true,
  refreshers: [],
  options: async (_propsValue, context) => {
    const tables = await tablesV2Client.listTables({ server: context.server });
    if (tables.length === 0) {
      return { options: [], disabled: true, placeholder: 'No tables yet. Create a table first.' };
    }
    return { options: tables.map((table) => ({ label: table.name, value: table.externalId })) };
  },
});

const recordId = Property.ShortText({
  displayName: 'Record ID',
  description: 'Usually comes from a Find Records step or a table trigger.',
  required: true,
});

const typecast = Property.Checkbox({
  displayName: 'Convert Values',
  description: 'Turns text into the Field type, for example "12.5" into a number, 03/04/2026 into a date, and adds a missing Dropdown option. Turn off to refuse any value that is not already the right type.',
  required: false,
  defaultValue: true,
  advanced: true,
});

const inputMode = Property.StaticDropdown({
  displayName: 'Input Mode',
  description: 'Fill in each Field, or give the values as JSON.',
  required: true,
  defaultValue: TablesV2InputMode.SIMPLE,
  options: {
    options: [
      { label: 'Simple (one input per Field)', value: TablesV2InputMode.SIMPLE },
      { label: 'JSON', value: TablesV2InputMode.JSON },
    ],
  },
});

async function listTableFields({ server, table }: { server: TablesV2Server; table: unknown }): Promise<TablesV2FieldWithOptions[] | null> {
  if (typeof table !== 'string' || table.length === 0) {
    return null;
  }
  return tablesV2Client.listFields({ server, tableExternalId: table });
}

function buildAllFieldInputProps({ fields }: { fields: TablesV2FieldWithOptions[] }): DynamicPropsValue {
  return Object.fromEntries(fields.map((field) => [field.externalId, buildFieldInputProps({ field })]));
}

function buildFieldInputProps({ field }: { field: TablesV2FieldWithOptions }) {
  const description = field.description ?? undefined;
  switch (field.type) {
    case FieldType.NUMBER:
      return Property.Number({ displayName: field.name, description, required: false });
    case FieldType.DATE:
    case FieldType.DATETIME:
      return Property.DateTime({ displayName: field.name, description, required: false });
    case FieldType.STATIC_DROPDOWN:
      return Property.StaticDropdown({
        displayName: field.name,
        description,
        required: false,
        options: { options: (field.options ?? []).map((option) => ({ label: option.value, value: option.value })) },
      });
    case FieldType.TEXT:
      return Property.LongText({ displayName: field.name, description, required: false });
  }
}

function buildFieldOptions({ fields }: { fields: TablesV2FieldWithOptions[] }) {
  return { options: fields.map((field) => ({ label: field.name, value: field.externalId })) };
}

export const tablesV2Props = {
  tableExternalId,
  recordId,
  typecast,
  inputMode,
  listTableFields,
  buildAllFieldInputProps,
  buildFieldOptions,
};
