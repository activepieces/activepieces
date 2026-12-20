import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import { snowflakeCommonProps, toAuthValue, withSnowflake } from '../common';
import { buildSetClause, dmlCount } from '../common/operations';
import { legacyUpdateOutputSchema } from '../common/output-schemas';
import { qualifiedName } from '../common/sql';

export const updateRowAction = createAction({
  name: 'update_row',
  classification: 'WRITE',
  displayName: 'Update Row',
  description: 'Update the rows that match a WHERE condition.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs an UPDATE with a hand-written WHERE condition on a table picked from dropdowns. Human-only; agents use Update Row by Key or Update Rows by Filter. Setting the same values again leaves the rows unchanged.',
    idempotent: true,
  },
  outputSchema: legacyUpdateOutputSchema,
  auth: snowflakeAuth,
  propertyGroups: [
    {
      key: 'table',
      display: 'section',
      label: 'Table',
      icon: 'inbox',
      props: ['database', 'schema', 'table'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['changes_note', 'table_update_values'],
    },
    {
      key: 'rows',
      display: 'section',
      label: 'Rows to Update',
      icon: 'filter',
      props: ['where_clause', 'update_all_rows'],
    },
  ],
  props: {
    database: snowflakeCommonProps.database,
    schema: snowflakeCommonProps.schema,
    table: snowflakeCommonProps.table,
    changes_note: Property.MarkDown({
      value: 'Columns you leave empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    table_update_values: snowflakeCommonProps.table_update_values,
    where_clause: Property.ShortText({
      displayName: 'WHERE Condition',
      description:
        'SQL condition, inserted as written: use only values you trust.',
      placeholder: "status = 'active'",
      required: false,
    }),
    update_all_rows: Property.Checkbox({
      displayName: 'Update All Rows',
      description: 'Turn on to update every row when WHERE Condition is empty.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { table, table_update_values, where_clause, update_all_rows } =
      context.propsValue;
    const values = Object.fromEntries(
      Object.entries(table_update_values).filter(
        ([, value]) => value !== null && value !== undefined && value !== ''
      )
    );
    if (Object.keys(values).length === 0) {
      throw new Error('At least one column value must be provided to update.');
    }
    const where = (where_clause ?? '').trim();
    if (where === '' && !update_all_rows) {
      throw new Error(
        'The WHERE condition is empty, which would update every row. Add a condition, or turn on "Update All Rows" if that is intended.'
      );
    }
    const set = buildSetClause(values);
    const target = qualifiedName({ value: table, label: 'Table' });
    const sql =
      where === ''
        ? `UPDATE ${target} SET ${set.clause}`
        : `UPDATE ${target} SET ${set.clause} WHERE ${where}`;
    const result = await withSnowflake({
      auth: toAuthValue(context.auth),
      fn: (session) => session.query({ sql, binds: set.binds }),
    });
    return {
      success: true,
      rows_updated: dmlCount({ result, key: 'number of rows updated' }),
    };
  },
});
