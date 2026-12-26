import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getComplianceSummaryAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_compliance_summary',
  displayName: 'Get Compliance Summary',
  description: 'Get the DMARC compliance scorecard of an account, with one row per domain',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns the DMARC scorecard of one account for the last days: overall compliance rate, email volume, how many domains have each policy and grade, and in Domains one row per domain with policy, compliance rate, volume, grade A to F and whether it is ready for a stronger policy. Use Get Report Stats for the totals of a single domain.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account to summarize.' }),
    days: Property.Number({
      displayName: 'Days',
      description: 'How many days back to look, from 1 to 90. Leave empty for 30.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.accountPath(propsValue)}/compliance_summary`,
      query: typeof propsValue.days === 'number' ? { days: String(dmarcReportApi.clamp({ value: propsValue.days, max: 90, fallback: 30 })) } : {},
    });
    const summary = dmarcReportApi.isRecord(body) ? body : {};
    const period = dmarcReportApi.isRecord(summary['period']) ? summary['period'] : {};
    const policies = dmarcReportApi.isRecord(summary['policy_distribution']) ? summary['policy_distribution'] : {};
    const grades = dmarcReportApi.isRecord(summary['grade_distribution']) ? summary['grade_distribution'] : {};
    return {
      ...dmarcReportRows.pick({ item: summary, keys: ['account_id', 'account_name'] }),
      ...dmarcReportRows.period(summary),
      period_days: period['days'] ?? null,
      ...dmarcReportRows.pick({ item: summary, keys: ['total_domains', 'active_domains', 'total_email_volume', 'overall_compliance_rate'] }),
      policy_none_domains: policies['none'] ?? null,
      policy_quarantine_domains: policies['quarantine'] ?? null,
      policy_reject_domains: policies['reject'] ?? null,
      policy_not_set_domains: policies['not_set'] ?? null,
      grade_a_domains: grades['A'] ?? null,
      grade_b_domains: grades['B'] ?? null,
      grade_c_domains: grades['C'] ?? null,
      grade_d_domains: grades['D'] ?? null,
      grade_f_domains: grades['F'] ?? null,
      domains: dmarcReportApi.records(summary['domains']).map((item) => ({
        ...dmarcReportRows.pick({ item, keys: DOMAIN_KEYS }),
        at_max_protection: item['at_max_protection'] === true,
      })),
    };
  },
});

const DOMAIN_KEYS = ['id', 'address', 'policy', 'compliance_rate', 'volume', 'grade', 'ready_to_advance', 'advance_to', 'readiness_note'] as const;
