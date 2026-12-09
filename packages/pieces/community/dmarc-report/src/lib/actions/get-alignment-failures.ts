import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getAlignmentFailuresAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_alignment_failures',
  displayName: 'Get Alignment Failures',
  description: 'List the senders whose email fails DMARC for a domain, worst first',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the senders that fail SPF and DKIM alignment for one domain in a period, ranked by failed emails. Each row in Failures has the sending service, its failure count and its share of all failures. Use it to decide which sender to fix first or to spot spoofing; use Get Top Sources for all senders.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to list the failing senders of.' }),
    period: dmarcReportProps.period({ extraPresets: [] }),
    customDates: dmarcReportProps.customDates(),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'The most senders to return, from 1 to 100.',
      required: false,
      defaultValue: 20,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.domainPath(propsValue)}/agg_reports/alignment_failures`,
      query: {
        ...dmarcReportProps.periodQuery(propsValue),
        limit: String(dmarcReportApi.clamp({ value: propsValue.limit, max: 100, fallback: 20 })),
      },
    });
    const result = dmarcReportApi.isRecord(body) ? body : {};
    return {
      domain: result['domain'] ?? null,
      ...dmarcReportRows.period(result),
      total_failure_sources: result['total_failure_sources'] ?? null,
      total_failure_count: result['total_failure_count'] ?? null,
      failures: dmarcReportApi.records(result['failures']).map((item) => dmarcReportRows.pick({ item, keys: FAILURE_KEYS })),
    };
  },
});

const FAILURE_KEYS = ['source', 'failure_count', 'percentage_of_total_failures'] as const;
