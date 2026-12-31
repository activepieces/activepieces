import { InputProperty, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { isObject } from './request';

export const moduleFields = {
  build,
  editableFieldNames,
};

function editableFieldNames({ response }: { response: unknown }): string[] {
  const editable = toObjects(isObject(response) ? response['fields'] : undefined).filter(isEditable);
  const isBoolean = (field: Record<string, unknown>) => str(field['data_type']).toLowerCase() === 'boolean';
  return [...editable.filter(isBoolean), ...editable.filter((field) => !isBoolean(field))].map((field) =>
    str(field['api_name'])
  );
}

function build({
  response,
  record,
  skip,
  choices,
}: {
  response: unknown;
  record: Record<string, unknown>;
  skip: string[];
  choices?: Record<string, FieldChoice>;
}): InputPropertyMap {
  const excluded = ['Tag', 'id', ...skip];
  const entries = toObjects(isObject(response) ? response['fields'] : undefined)
    .filter((field) => isEditable(field) && !excluded.includes(str(field['api_name'])))
    .map((field): [string, InputProperty] => {
      const apiName = str(field['api_name']);
      return [apiName, toProperty({ field, apiName, value: record[apiName], choice: choices?.[apiName] })];
    });
  return Object.fromEntries(entries);
}

function toProperty({
  field,
  apiName,
  value,
  choice,
}: {
  field: Record<string, unknown>;
  apiName: string;
  value: unknown;
  choice?: FieldChoice;
}): InputProperty {
  const displayName = str(field['display_label']) || str(field['field_label']) || apiName;
  const description = readTooltip(field['tooltip']);
  const text = typeof value === 'string' ? value : undefined;

  if (choice) {
    return Property.StaticDropdown({
      displayName: choice.displayName,
      description,
      required: false,
      defaultValue: isObject(value) && typeof value['id'] === 'string' ? value['id'] : undefined,
      options: { options: choice.options },
    });
  }

  switch (str(field['data_type']).toLowerCase()) {
    case 'picklist':
      return Property.StaticDropdown({
        displayName,
        description,
        required: false,
        defaultValue: text,
        options: { options: pickListOptions(field) },
      });
    case 'multiselectpicklist':
      return Property.StaticMultiSelectDropdown({
        displayName,
        description,
        required: false,
        defaultValue: isStringArray(value) ? value : undefined,
        options: { options: pickListOptions(field) },
      });
    case 'boolean':
      return Property.Checkbox({
        displayName,
        description,
        required: false,
        defaultValue: Boolean(value),
      });
    case 'date':
      return Property.ShortText({
        displayName,
        description: description ?? 'Format: YYYY-MM-DD',
        required: false,
        defaultValue: text,
      });
    case 'datetime':
      return Property.DateTime({
        displayName,
        description,
        required: false,
        defaultValue: text,
      });
    case 'integer':
    case 'long':
    case 'double':
    case 'decimal':
    case 'currency':
    case 'percent':
      return Property.Number({
        displayName,
        description,
        required: false,
        defaultValue: typeof value === 'number' && Number.isFinite(value) ? value : undefined,
      });
    default:
      if (apiName === 'Description') {
        return Property.LongText({
          displayName: 'Description',
          description,
          required: false,
          defaultValue: text,
        });
      }
      return Property.ShortText({
        displayName,
        description,
        required: false,
        defaultValue: text,
      });
  }
}

function isEditable(field: Record<string, unknown>): boolean {
  if (field['read_only'] || field['field_read_only']) return false;
  const viewType = field['view_type'];
  return isObject(viewType) && viewType['edit'] === true && str(field['api_name']) !== '';
}

function readTooltip(tooltip: unknown): string | undefined {
  const value = isObject(tooltip) ? tooltip['value'] : tooltip;
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function pickListOptions(field: Record<string, unknown>): { label: string; value: string }[] {
  return toObjects(field['pick_list_values']).map((item) => ({
    label: str(item['display_value']),
    value: str(item['actual_value']),
  }));
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toObjects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

type FieldChoice = {
  displayName: string;
  options: { label: string; value: string }[];
};
