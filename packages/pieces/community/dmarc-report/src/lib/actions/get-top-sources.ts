import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getTopSourcesAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_top_sources',
  displayName: 'Get Top Sources',
  description: 'List the services that send the most email for a domain, with how much of it passes DMARC',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the top email senders of one domain for a period, largest volume first. Each row in Sources is one sending service (such as google.com or Unknown) with total, compliant and non-compliant emails and the compliance rate. Use Get Alignment Failures to rank only the failing senders.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to list the senders of.' }),
    period: dmarcReportProps.period({ extraPresets: [] }),
    customDates: dmarcReportProps.customDates(),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'The most senders to return, from 1 to 50.',
      required: false,
      defaultValue: 10,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.domainPath(propsValue)}/agg_reports/top_sources`,
      query: {
        ...dmarcReportProps.periodQuery(propsValue),
        limit: String(dmarcReportApi.clamp({ value: propsValue.limit, max: 50, fallback: 10 })),
      },
    });
    const result = dmarcReportApi.isRecord(body) ? body : {};
    return {
      domain: result['domain'] ?? null,
      ...dmarcReportRows.period(result),
      total_sources: result['total_sources'] ?? null,
      sources: dmarcReportApi.records(result['sources']).map((item) => dmarcReportRows.pick({ item, keys: SOURCE_KEYS })),
    };
  },
});

const SOURCE_KEYS = ['source', 'total', 'compliant', 'non_compliant', 'compliance_rate'] as const;
