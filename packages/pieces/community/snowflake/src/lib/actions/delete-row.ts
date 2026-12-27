import { createAction, Property } from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import { snowflakeCommonProps, toAuthValue, withSnowflake } from '../common';
import { dmlCount } from '../common/operations';
import { legacyDeleteOutputSchema } from '../common/output-schemas';
import { qualifiedName } from '../common/sql';

export const deleteRowAction = createAction({
  name: 'delete_row',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Row',
  description: 'Delete the rows that match a WHERE condition.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs a DELETE with a hand-written, required WHERE condition on a table picked from dropdowns. Human-only; agents use Delete Row by Key or Delete Rows by Filter. Deleted rows cannot be restored by a retry.',
    idempotent: false,
  },
  outputSchema: legacyDeleteOutputSchema,
  auth: snowflakeAuth,
  props: {
    database: snowflakeCommonProps.database,
    schema: snowflakeCommonProps.schema,
    table: snowflakeCommonProps.table,
    where_clause: Property.ShortText({
      displayName: 'WHERE Condition',
      description:
        'SQL condition, inserted as written: use only values you trust.',
      placeholder: "status = 'active'",
      required: true,
    }),
  },
  async run(context) {
    const { table, where_clause } = context.propsValue;
    const where = (where_clause ?? '').trim();
    if (where === '') {
      throw new Error('The WHERE condition is required to delete rows.');
    }
    const sql = `DELETE FROM ${qualifiedName({
      value: table,
      label: 'Table',
    })} WHERE ${where}`;
    const result = await withSnowflake({
      auth: toAuthValue(context.auth),
      fn: (session) => session.query({ sql }),
    });
    return {
      success: true,
      rows_deleted: dmlCount({ result, key: 'number of rows deleted' }),
    };
  },
});
