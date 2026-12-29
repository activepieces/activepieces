import { createAction, Property } from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import {
  DEFAULT_APPLICATION_NAME,
  toAuthValue,
  withSnowflake,
} from '../common';
import { rawRowsOutputSchema } from '../common/output-schemas';
import { toBind } from '../common/sql';

const DEFAULT_QUERY_TIMEOUT = 30000;

export const runQuery = createAction({
  name: 'runQuery',
  classification: 'WRITE',
  displayName: 'Run Query',
  description: 'Run a SQL statement and return the rows it produces.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs one arbitrary SQL statement (SELECT, DML or DDL) and returns all result rows. Human-only escape hatch; agents should use Run Select Query for reads and the dedicated row actions for writes. Re-running repeats any change the statement makes.',
    idempotent: false,
  },
  outputSchema: rawRowsOutputSchema,
  auth: snowflakeAuth,
  props: {
    sqlText: Property.LongText({
      displayName: 'SQL Query',
      description: 'Use :1, :2 or ? for values from Parameters.',
      placeholder: 'SELECT * FROM orders WHERE id = :1',
      required: true,
    }),
    binds: Property.Array({
      displayName: 'Parameters',
      description:
        'Values for :1, :2 or ?, in the order they appear in the query.',
      required: false,
    }),
    timeout: Property.Number({
      displayName: 'Query Timeout',
      description:
        'Milliseconds a query may run. Empty: 30000 (30 s), max 540000.',
      advanced: true,
      required: false,
      defaultValue: DEFAULT_QUERY_TIMEOUT,
    }),
    application: Property.ShortText({
      displayName: 'Application Name',
      description:
        'Label shown as Client Application in Snowflake query history.',
      advanced: true,
      required: false,
      defaultValue: DEFAULT_APPLICATION_NAME,
    }),
  },
  async run(context) {
    const { sqlText, binds, timeout, application } = context.propsValue;
    const result = await withSnowflake({
      auth: toAuthValue(context.auth),
      application: application || DEFAULT_APPLICATION_NAME,
      statementTimeoutSeconds: (timeout ?? DEFAULT_QUERY_TIMEOUT) / 1000,
      fn: (session) =>
        session.query({ sql: sqlText, binds: (binds ?? []).map(toBind) }),
    });
    return result.rows;
  },
});
