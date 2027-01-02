import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, createTrigger, StaticPropsValue, TriggerStrategy } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

const props = {
  accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
  domainId: dmarcReportProps.domain({ description: 'The domain to watch.' }),
};

export const newAggregateReportTrigger = reportTrigger({
  name: 'new_aggregate_report',
  displayName: 'New Aggregate Report',
  description: 'Triggers when DMARC Report receives a new aggregate (RUA) report for a domain',
  aiDescription:
    'Fires once for each new DMARC aggregate report of one domain, found by checking every few minutes. One payload is one report from one mail provider: who sent it, the day it covers, the policy it saw and how many records it holds.',
  sampleData: {
    id: 1,
    report_id: '1627703331531660819',
    org_name: 'google.com',
    email: 'noreply-dmarc-support@google.com',
    extra_contact_info: 'https://support.google.com/a/answer/2466580',
    date_begin: '2026-02-10T00:00:00.000Z',
    date_end: '2026-02-10T23:59:59.000Z',
    policy_domain: 'example.com',
    domain_policy: 'reject',
    subdomain_policy: 'reject',
    dkim_alignment: 's',
    spf_alignment: 's',
    percentage: 100,
    records_count: 1,
    report_email_message_id: 'CADzZ48nQp+vKj7Bz1xJqQ@mail.gmail.com',
    domain_id: 1,
    created_at: '2026-02-11T03:14:00.000Z',
    updated_at: '2026-02-11T03:14:00.000Z',
  },
  load: async ({ apiKey, domainPath, lastFetchEpochMS }) => {
    const since = lastFetchEpochMS === 0 ? Date.now() - TEST_WINDOW_MS : lastFetchEpochMS - LATE_REPORT_WINDOW_MS;
    const reports = await dmarcReportApi.list({
      apiKey,
      path: `${domainPath}/agg_reports.json`,
      query: { 'q[date_begin_gteq]': new Date(since).toISOString().slice(0, 10) },
      limit: MAX_REPORTS_PER_POLL,
    });
    return reports.map(dmarcReportRows.aggregateReport);
  },
});

export const newFailureReportTrigger = reportTrigger({
  name: 'new_failure_report',
  displayName: 'New Failure Report',
  description: 'Triggers when DMARC Report receives a new failure (RUF, forensic) report for a domain',
  aiDescription:
    'Fires once for each new DMARC failure (forensic) report of one domain, found by checking every few minutes. One payload is one message that failed DMARC: subject, sender, recipient, delivery result and the raw report headers. Many mail providers never send failure reports.',
  sampleData: {
    id: 1,
    domain_id: 1,
    subject: 'Rent Reminder',
    from_address: 'sender@example.com',
    original_rcpt_to: 'recipient@example.net',
    reported_domain: 'example.com',
    feedback_type: 'auth-failure',
    auth_failure: 'dmarc',
    delivery_result: 'delivered',
    arrival_date: '2026-04-30T02:09:09.000Z',
    original_message_date: null,
    message_id: '<01010101010101010101010101010101@mail.example.com>',
    user_agent: 'Lua/1.0',
    reporting_mta: '',
    reported_uri: '',
    removal_recipient: '',
    report_email_message_id: null,
    raw_report:
      'Feedback-Type: auth-failure\r\nUser-Agent: Lua/1.0\r\nVersion: 1.0\r\nAuthentication-Results: dmarc=fail (p=none; dis=none) header.from=example.com\r\nSource-IP: 203.0.113.10\r\nDelivery-Result: delivered\r\nAuth-Failure: dmarc\r\nReported-Domain: example.com\r\n',
    created_at: '2026-04-30T02:12:33.522Z',
    updated_at: '2026-04-30T02:12:33.522Z',
    ip_address_id: 2,
    source_ip: '203.0.113.10',
    source_country: 'ro',
    source_ptr: null,
  },
  load: async ({ apiKey, domainPath, lastFetchEpochMS }) => {
    const since = lastFetchEpochMS === 0 ? Date.now() - TEST_WINDOW_MS : lastFetchEpochMS;
    const reports = await dmarcReportApi.list({
      apiKey,
      path: `${domainPath}/forensic_reports.json`,
      query: { 'q[created_at_gteq]': new Date(since).toISOString() },
      limit: MAX_REPORTS_PER_POLL,
    });
    return reports.map(dmarcReportRows.failureReport);
  },
});

function reportTrigger({
  name,
  displayName,
  description,
  aiDescription,
  sampleData,
  load,
}: {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  sampleData: Record<string, unknown>;
  load: (params: { apiKey: string; domainPath: string; lastFetchEpochMS: number }) => Promise<Record<string, unknown>[]>;
}) {
  const polling: Polling<AppConnectionValueForAuthProperty<typeof dmarcReportAuth>, StaticPropsValue<typeof props>> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, propsValue, lastFetchEpochMS }) => {
      const rows = await load({ apiKey: auth.secret_text, domainPath: dmarcReportApi.domainPath(propsValue), lastFetchEpochMS });
      return rows
        .map((row) => ({ epochMilliSeconds: Date.parse(String(row['created_at'])), data: row }))
        .filter((item) => Number.isFinite(item.epochMilliSeconds))
        .sort((a, b) => b.epochMilliSeconds - a.epochMilliSeconds);
    },
  };
  return createTrigger({
    auth: dmarcReportAuth,
    name,
    classification: 'READ',
    displayName,
    description,
    aiMetadata: { description: aiDescription },
    props,
    sampleData,
    type: TriggerStrategy.POLLING,
    async test(context) {
      return pollingHelper.test(polling, context);
    },
    async onEnable(context) {
      await pollingHelper.onEnable(polling, context);
    },
    async onDisable(context) {
      await pollingHelper.onDisable(polling, context);
    },
    async run(context) {
      return pollingHelper.poll(polling, context);
    },
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TEST_WINDOW_MS = 30 * DAY_MS;
const LATE_REPORT_WINDOW_MS = 7 * DAY_MS;
const MAX_REPORTS_PER_POLL = 1000;
