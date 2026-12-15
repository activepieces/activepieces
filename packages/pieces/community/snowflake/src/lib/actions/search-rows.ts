import { createAction, Property } from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import { snowflakeCommonProps, toAuthValue, withSnowflake } from '../common';
import { rawRowsOutputSchema } from '../common/output-schemas';
import { boundedInteger, qualifiedName } from '../common/sql';

export const searchRowsAction = createAction({
  name: 'search_rows',
  classification: 'SEARCH',
  displayName: 'Search Rows',
  description:
    'Find rows with an optional condition, sort order and row limit.',
  audience: 'human',
  aiMetadata: {
    description:
      'Returns rows matching a hand-written WHERE and ORDER BY on a table picked from dropdowns. Human-only; agents use Find Rows with structured filters. Read-only.',
    idempotent: true,
  },
  outputSchema: rawRowsOutputSchema,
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
      key: 'filter',
      display: 'section',
      label: 'Filter',
      icon: 'filter',
      props: ['where_clause', 'order_by', 'limit'],
    },
  ],
  props: {
    database: snowflakeCommonProps.database,
    schema: snowflakeCommonProps.schema,
    table: snowflakeCommonProps.table,
    where_clause: Property.ShortText({
      displayName: 'WHERE Condition',
      description:
        'SQL condition, inserted as written: use only values you trust.',
      placeholder: "status = 'active'",
      required: false,
    }),
    order_by: Property.ShortText({
      displayName: 'Sort By',
      description: 'Columns and direction, inserted as written.',
      placeholder: 'created_at DESC',
      width: 'half',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Row Limit',
      description: 'Most rows to return, 1 to 10000. Empty: 100.',
      width: 'half',
      required: false,
      defaultValue: 100,
    }),
  },
  async run(context) {
    const { table, where_clause, order_by, limit } = context.propsValue;
    const rowLimit = boundedInteger({
      value:
        limit === undefined || limit === null ? undefined : Math.trunc(limit),
      defaultValue: 100,
      min: 1,
      max: 10000,
      label: 'Row Limit',
    });
    let sql = `SELECT * FROM ${qualifiedName({
      value: table,
      label: 'Table',
    })}`;
    if (where_clause && where_clause.trim() !== '')
      sql += ` WHERE ${where_clause}`;
    if (order_by && order_by.trim() !== '') sql += ` ORDER BY ${order_by}`;
    sql += ` LIMIT ${rowLimit}`;
    const result = await withSnowflake({
      auth: toAuthValue(context.auth),
      fn: (session) => session.query({ sql, maxRows: rowLimit }),
    });
    return result.rows;
  },
});
