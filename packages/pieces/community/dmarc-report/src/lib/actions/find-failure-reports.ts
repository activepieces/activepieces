import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const findFailureReportsAction = createAction({
  auth: dmarcReportAuth,
  name: 'find_failure_reports',
  displayName: 'Find Failure Reports',
  description: 'List the failure (RUF, forensic) reports about single messages that failed DMARC for a domain',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the DMARC failure (forensic) reports of one domain, optionally only those DMARC Report received in a date range. Each row is one message that failed DMARC: subject, sender, recipient, delivery result and the raw report headers with the source IP. Many providers send no failure reports, so an empty list is normal.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to list the reports of.' }),
    from: Property.DateTime({
      displayName: 'From',
      description: 'Only reports DMARC Report received at this time or later. Leave empty for no start.',
      required: false,
    }),
    to: Property.DateTime({
      displayName: 'To',
      description: 'Only reports DMARC Report received at this time or earlier. Leave empty for no end.',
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
    const from = dmarcReportApi.text(propsValue.from);
    const to = dmarcReportApi.text(propsValue.to);
    const reports = await dmarcReportApi.list({
      apiKey: auth.secret_text,
      path: `${dmarcReportApi.domainPath(propsValue)}/forensic_reports.json`,
      query: {
        ...(from === undefined ? {} : { 'q[created_at_gteq]': from }),
        ...(to === undefined ? {} : { 'q[created_at_lteq]': to }),
      },
      limit: dmarcReportApi.clamp({ value: propsValue.limit, max: 500, fallback: 25 }),
    });
    return reports.map(dmarcReportRows.failureReport);
  },
});
