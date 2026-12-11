import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const findAggregateReportsAction = createAction({
  auth: dmarcReportAuth,
  name: 'find_aggregate_reports',
  displayName: 'Find Aggregate Reports',
  description: 'List the aggregate (RUA) reports mail providers sent for a domain',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the DMARC aggregate reports of one domain, optionally only those whose reporting day falls in a date range. Each row is one report from one mail provider: who sent it, the day it covers, the policy it saw and how many records it holds. For totals use Get Report Stats instead; this lists the reports themselves.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to list the reports of.' }),
    from: Property.DateTime({
      displayName: 'From',
      description: 'Only reports that cover this day or a later one. Leave empty for no start.',
      required: false,
    }),
    to: Property.DateTime({
      displayName: 'To',
      description: 'Only reports that cover this day or an earlier one. Leave empty for no end.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'The most reports to return, from 1 to 500.',
      required: false,
      defaultValue: 25,
    }),
  },
  async run({ auth, propsValue }) {
    const from = dmarcReportApi.day(propsValue.from);
    const to = dmarcReportApi.day(propsValue.to);
    const reports = await dmarcReportApi.list({
      apiKey: auth.secret_text,
      path: `${dmarcReportApi.domainPath(propsValue)}/agg_reports.json`,
      query: {
        ...(from === undefined ? {} : { 'q[date_begin_gteq]': from }),
        ...(to === undefined ? {} : { 'q[date_begin_lteq]': to }),
      },
      limit: dmarcReportApi.clamp({ value: propsValue.limit, max: 500, fallback: 25 }),
    });
    return reports.map(dmarcReportRows.aggregateReport);
  },
});
