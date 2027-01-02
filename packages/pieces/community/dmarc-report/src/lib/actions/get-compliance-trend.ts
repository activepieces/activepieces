import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getComplianceTrendAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_compliance_trend',
  displayName: 'Get Compliance Trend',
  description: 'Get the daily DMARC compliance of a domain, one row per day',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns the DMARC numbers of one domain per day for a period, oldest day first, plus the totals of the whole period. Each row in Data Points has the date, compliant, non-compliant, forwarded and total emails and the compliance rate. Use it to chart progress or find the day compliance dropped.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to get the trend of.' }),
    period: dmarcReportProps.period({ extraPresets: [60, 90] }),
    customDates: dmarcReportProps.customDates(),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.domainPath(propsValue)}/agg_reports/trends`,
      query: dmarcReportProps.periodQuery(propsValue),
    });
    const result = dmarcReportApi.isRecord(body) ? body : {};
    return {
      domain: result['domain'] ?? null,
      ...dmarcReportRows.period(result),
      ...dmarcReportRows.pick({ item: dmarcReportApi.isRecord(result['summary']) ? result['summary'] : {}, keys: SUMMARY_KEYS }),
      data_points: dmarcReportApi.records(result['data_points']).map((item) => dmarcReportRows.pick({ item, keys: DATA_POINT_KEYS })),
    };
  },
});

const SUMMARY_KEYS = ['total_days', 'total_volume', 'total_compliant', 'total_non_compliant', 'total_forwarded', 'overall_compliance_rate'] as const;
const DATA_POINT_KEYS = ['date', 'compliant', 'non_compliant', 'forwarded', 'total', 'compliance_rate'] as const;
