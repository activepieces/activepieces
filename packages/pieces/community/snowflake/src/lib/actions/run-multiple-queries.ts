import { createAction, Property } from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import {
  DEFAULT_APPLICATION_NAME,
  toAuthValue,
  withSnowflake,
} from '../common';
import { multipleQueriesOutputSchema } from '../common/output-schemas';
import { toBind } from '../common/sql';

const DEFAULT_QUERY_TIMEOUT = 30000;

export const runMultipleQueries = createAction({
  name: 'runMultipleQueries',
  classification: 'WRITE',
  displayName: 'Run Multiple Queries',
  description:
    'Run several SQL statements in order, optionally as one transaction.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs an ordered list of SQL statements in one session, optionally inside one transaction that rolls back on failure. Human-only; agents chain the atomic actions instead. Re-running repeats every change.',
    idempotent: false,
  },
  outputSchema: multipleQueriesOutputSchema,
  auth: snowflakeAuth,
  propertyGroups: [
    {
      key: 'queries',
      display: 'section',
      label: 'Queries',
      icon: 'code',
      props: ['sqlTexts', 'binds', 'useTransaction'],
    },
  ],
  props: {
    sqlTexts: Property.Array({
      displayName: 'SQL Queries',
      description: 'Run in order. Use :1, :2 for Parameters; avoid ? here.',
      required: true,
    }),
    binds: Property.Array({
      displayName: 'Parameters',
      description:
        'Values for :1, :2, shared by every query. Unused ones are fine.',
      required: false,
    }),
    useTransaction: Property.Checkbox({
      displayName: 'Use Transaction',
      description:
        'Undo every change if one query fails. DDL like CREATE always commits.',
      required: false,
      defaultValue: false,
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
    const { sqlTexts, binds, useTransaction, timeout, application } =
      context.propsValue;
    const bindValues = (binds ?? []).map(toBind);
    return withSnowflake({
      auth: toAuthValue(context.auth),
      application: application || DEFAULT_APPLICATION_NAME,
      statementTimeoutSeconds: (timeout ?? DEFAULT_QUERY_TIMEOUT) / 1000,
      fn: async (session) => {
        const results: { query: string; result: unknown[] }[] = [];
        if (useTransaction) await session.query({ sql: 'BEGIN' });
        try {
          for (const sqlText of sqlTexts) {
            const query = String(sqlText);
            const result = await session.query({
              sql: query,
              binds: bindValues,
            });
            results.push({ query, result: result.rows });
          }
          if (useTransaction) await session.query({ sql: 'COMMIT' });
        } catch (error) {
          if (useTransaction) {
            await session.query({ sql: 'ROLLBACK' }).catch(() => undefined);
          }
          throw error;
        }
        return results;
      },
    });
  },
});
