import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getReportStatsAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_report_stats',
  displayName: 'Get Report Stats',
  description: 'Get the email totals of a domain for a period: compliant, non-compliant, forwarded and what receivers did with them',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns the totals from the aggregate reports of one domain for a period: total, compliant, non-compliant and forwarded emails, how many got the disposition none, quarantine or reject, and how many passed SPF and DKIM. Use Get Compliance Trend for the same numbers per day and Get Top Sources for them per sender.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to get the totals of.' }),
    period: dmarcReportProps.period({ extraPresets: [] }),
    customDates: dmarcReportProps.customDates(),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.domainPath(propsValue)}/agg_reports/agg_report_stats`,
      query: dmarcReportProps.periodQuery(propsValue),
    });
    return dmarcReportRows.pick({ item: dmarcReportApi.isRecord(body) ? body : {}, keys: STATS_KEYS });
  },
});

const STATS_KEYS = ['total', 'compliant', 'non_compliant', 'forwarded', 'none', 'quarantine', 'reject', 'spf_count', 'dkim_count', 'reject_count'] as const;
