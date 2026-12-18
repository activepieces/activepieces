import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { netsuiteAuth } from '../..';
import { NetSuiteClient } from '../common/client';
import { format as formatSQL, ParamItems } from 'sql-formatter';

export const runSuiteQL = createAction({
  name: 'runSuiteQL',
  classification: 'SEARCH',
  auth: netsuiteAuth,
  displayName: 'Run SuiteQL Query',
  description: 'Runs a SuiteQL query and returns every matching row.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs an arbitrary SuiteQL (Oracle SQL) query against NetSuite and returns all matching rows, auto-paginating across results. Use this for flexible read queries across any NetSuite record type when no dedicated action fits. Pass dynamic values via numbered placeholders (:1, :2, ...) and the Arguments list rather than interpolating into the query string. This is a read-only query and is safe to repeat.',
    idempotent: true,
  },
  props: {
    markdown: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value:
        'Never put step data straight into the query. Write `:1`, `:2` where each value goes and list the values under **Arguments**; each is sent as text.',
    }),

    query: Property.ShortText({
      displayName: 'Query',
      description: 'A SuiteQL (Oracle SQL) SELECT statement.',
      placeholder: 'SELECT * FROM customer WHERE id = :1',
      required: true,
    }),

    args: Property.Array({
      displayName: 'Arguments',
      description: 'Values for :1, :2 and so on, in order.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'query',
      display: 'section',
      label: 'SuiteQL',
      icon: 'code',
      props: ['markdown', 'query', 'args'],
    },
  ],
  async run(context) {
    const client = new NetSuiteClient(context.auth.props);

    const query = context.propsValue.query;
    const args: string[] = (context.propsValue.args as string[]) || [];

    // numbered placeholders: https://github.com/sql-formatter-org/sql-formatter/blob/master/docs/params.md#numbered-placeholders
    const formattedArgs = args.reduce((acc, arg, idx) => {
      // numbered placeholders are 1 indexed
      const argNum = idx + 1;
      // use q notation to escape quotes
      acc[argNum] = `q'{${arg}}'`;
      return acc;
    }, {} as ParamItems);

    // netsuite uses oracle sql: https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_156257790831.html
    const formattedSQL = formatSQL(query, {
      language: 'plsql',
      params: formattedArgs,
    });

    return client.makePaginatedRequest({
      method: HttpMethod.POST,
      url: `${client.baseUrl}/services/rest/query/v1/suiteql`,
      body: {
        q: formattedSQL,
      },
    });
  },
});
