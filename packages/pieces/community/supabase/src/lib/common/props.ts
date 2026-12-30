import { DropdownOption, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { supabaseAuth } from '../auth';
import { DEFAULT_SCHEMA } from './client';
import { supabaseRows } from './rows';
import { SupabaseColumn, supabaseSchema } from './schema';

export const supabaseCommon = {
  schema: Property.ShortText({
    displayName: 'Schema',
    description: 'Change only if the table is not in the public schema.',
    required: false,
    defaultValue: DEFAULT_SCHEMA,
    advanced: true,
  }),

  table_name: Property.Dropdown({
    auth: supabaseAuth,
    displayName: 'Table',
    description: 'Only tables exposed through the Supabase Data API are listed.',
    required: true,
    refreshers: ['schema'],
    options: async ({ auth, schema }) => {
      if (!auth) {
        return unavailable('Connect your account first.');
      }
      try {
        const tables = await supabaseSchema.tables({ auth: auth.props, schema: textOf(schema) });
        return tables.length === 0
          ? unavailable('No tables found in this schema.')
          : { disabled: false, options: tables.map((name) => ({ label: name, value: name })) };
      } catch (error) {
        return unavailable(messageOf(error));
      }
    },
  }),

  filter_column: columnDropdown({
    displayName: 'Column',
    description: 'Rows are matched on this column.',
    required: true,
  }),

  match_column: columnDropdown({
    displayName: 'Match Column',
    description: 'A unique column. Rows with the same value here are updated.',
    required: true,
    likelyKeysFirst: true,
  }),

  order_by: columnDropdown({
    displayName: 'Order By',
    description: 'Leave empty to order by the primary key. A publishable or Anonymous key cannot read the primary key, so pick a unique column when you read more than one page.',
    required: false,
  }),

  columns_to_clear: Property.MultiSelectDropdown({
    auth: supabaseAuth,
    displayName: 'Columns to Clear',
    description: 'These columns are emptied, even if they have a value above. A list or JSON column that cannot be null becomes [] or {}; every other column becomes null.',
    required: false,
    refreshers: ['schema', 'table_name'],
    options: ({ auth, schema, table_name }) => loadColumnOptions({ auth, schema, table: table_name }),
  }),

  table_columns: rowFields({ displayName: 'Row Data', showRequired: true, showDefault: true, emptyHelp: 'not-sent' }),
  update_fields: rowFields({ displayName: 'New Values', emptyHelp: 'unchanged' }),
  upsert_fields: rowFields({ displayName: 'Row Data', showRequired: true, emptyHelp: 'unchanged' }),
};

function columnDropdown<Required extends boolean>({
  displayName,
  description,
  required,
  likelyKeysFirst = false,
}: ColumnDropdownParams<Required>) {
  return Property.Dropdown<string, Required, typeof supabaseAuth>({
    auth: supabaseAuth,
    displayName,
    description,
    required,
    refreshers: ['schema', 'table_name'],
    options: ({ auth, schema, table_name }) =>
      loadColumnOptions({ auth, schema, table: table_name, likelyKeysFirst }),
  });
}

function rowFields({ displayName, emptyHelp, showRequired = false, showDefault = false }: RowFieldsParams) {
  return Property.DynamicProperties({
    auth: supabaseAuth,
    displayName,
    description: 'Pick a table to load one field per column.',
    required: true,
    refreshers: ['schema', 'table_name'],
    props: async ({ auth, schema, table_name }): Promise<DynamicPropsValue> => {
      const table = textOf(table_name);
      if (!auth || !table) {
        return {};
      }
      const columns = await supabaseSchema.columns({ auth: auth.props, schema: textOf(schema), table });
      return Object.fromEntries(
        columns.map((column) => {
          const isRequired = !column.isNullable && !column.hasDefault;
          const required = showRequired && isRequired ? requiredHelp(column) : '';
          const fallback = showDefault && column.hasDefault ? 'Leave empty to use the column default.' : '';
          return [column.name, fieldFor({
            column,
            help: [required, fallback],
            emptyHelp: emptyHelp === 'not-sent' && isRequired ? 'saved' : emptyHelp,
          })];
        })
      );
    },
  });
}

function requiredHelp({ isPrimaryKey }: SupabaseColumn): string {
  return isPrimaryKey ? 'Required, unless Supabase numbers the rows itself.' : 'Required.';
}

function fieldFor({ column, help, emptyHelp }: FieldParams) {
  const type = column.type.toLowerCase();
  const typeName = TYPE_ALIASES[type] ?? type;
  const describe = (hint = '') => [`Column type: ${column.type}.`, hint, ...help].filter(Boolean).join(' ');
  const base = { displayName: column.name, required: false };

  const kind = supabaseRows.columnKind(type);

  if (kind === 'list') {
    return Property.Array({ ...base, description: describe(`An empty list ${EMPTY_HELP[emptyHelp]}`) });
  }
  if (kind === 'json') {
    return Property.Json({ ...base, description: describe(`An empty {} ${EMPTY_HELP[emptyHelp]}`) });
  }
  if (type === 'boolean') {
    return Property.StaticDropdown({
      ...base,
      description: describe(),
      options: {
        options: [
          { label: 'True', value: true },
          { label: 'False', value: false },
        ],
      },
    });
  }
  if (SAFE_NUMBER_TYPES.includes(typeName)) {
    return Property.Number({ ...base, description: describe() });
  }
  if (type === 'date') {
    return Property.ShortText({ ...base, description: describe('Write it as 2026-12-25.') });
  }
  if (type.startsWith('timestamp') || type === 'date-time') {
    return Property.ShortText({ ...base, description: describe('Write it as 2026-12-25T14:30:00Z.') });
  }
  const isShort = SHORT_TEXT_TYPES.includes(typeName) || /email|(?:^|[^a-z])id(?:[^a-z]|$)/i.test(column.name) || /[a-z]I[dD]$/.test(column.name);
  return isShort
    ? Property.ShortText({ ...base, description: describe() })
    : Property.LongText({ ...base, description: describe() });
}

async function loadColumnOptions({ auth, schema, table, likelyKeysFirst = false }: ColumnOptionsParams) {
  const tableName = textOf(table);
  if (!auth || !tableName) {
    return unavailable('Please select a table first');
  }
  try {
    const columns = await supabaseSchema.columns({ auth: auth.props, schema: textOf(schema), table: tableName });
    const ordered = likelyKeysFirst ? [...columns].sort((a, b) => keyRank(a) - keyRank(b)) : columns;
    return {
      disabled: false,
      options: ordered.map(({ name, type }) => ({ label: `${name} (${type})`, value: name })),
    };
  } catch (error) {
    return unavailable(messageOf(error));
  }
}

function keyRank({ name, isPrimaryKey }: SupabaseColumn): number {
  if (isPrimaryKey || name === 'id') {
    return 0;
  }
  if (name.includes('_id')) {
    return 1;
  }
  return name === 'email' ? 2 : 3;
}

function unavailable(placeholder: string): UnavailableOptions {
  return { disabled: true, options: [], placeholder };
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not reach Supabase.';
}

const EMPTY_HELP = {
  saved: 'is saved as it is.',
  'not-sent': 'is not sent.',
  unchanged: 'leaves the column unchanged. To empty it, use Columns to Clear.',
};
const TYPE_ALIASES: Record<string, string> = {
  int2: 'smallint',
  int16: 'smallint',
  int4: 'integer',
  int32: 'integer',
  int8: 'bigint',
  int64: 'bigint',
  float: 'real',
  float4: 'real',
  float8: 'double precision',
  double: 'double precision',
};
const SAFE_NUMBER_TYPES = ['integer', 'smallint', 'real', 'double precision'];
const SHORT_TEXT_TYPES = ['bigint', 'numeric', 'decimal', 'number', 'uuid'];

type ColumnDropdownParams<Required extends boolean> = {
  displayName: string;
  description: string;
  required: Required;
  likelyKeysFirst?: boolean;
};
type FieldParams = { column: SupabaseColumn; help: string[]; emptyHelp: keyof typeof EMPTY_HELP };
type RowFieldsParams = { displayName: string; emptyHelp: 'not-sent' | 'unchanged'; showRequired?: boolean; showDefault?: boolean };
type ColumnOptionsParams = {
  auth: { props: { url: string; apiKey: string } } | undefined;
  schema: unknown;
  table: unknown;
  likelyKeysFirst?: boolean;
};
type UnavailableOptions = { disabled: boolean; options: DropdownOption<string>[]; placeholder: string };
