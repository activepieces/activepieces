import { afterEach, describe, expect, it, vi } from 'vitest';
import { dmarcReport } from '../src';
import { addDomainAction } from '../src/lib/actions/add-domain';
import { findAggregateReportsAction } from '../src/lib/actions/find-aggregate-reports';
import { findAlertsAction } from '../src/lib/actions/find-alerts';
import { findDomainsAction } from '../src/lib/actions/find-domains';
import { findFailureReportsAction } from '../src/lib/actions/find-failure-reports';
import { getAlignmentFailuresAction } from '../src/lib/actions/get-alignment-failures';
import { getComplianceSummaryAction } from '../src/lib/actions/get-compliance-summary';
import { getComplianceTrendAction } from '../src/lib/actions/get-compliance-trend';
import { getDomainAction } from '../src/lib/actions/get-domain';
import { getReportStatsAction } from '../src/lib/actions/get-report-stats';
import { getTopSourcesAction } from '../src/lib/actions/get-top-sources';
import { dmarcReportAuth } from '../src/lib/auth';
import { dmarcReportApi } from '../src/lib/common/client';
import { newAggregateReportTrigger, newFailureReportTrigger } from '../src/lib/triggers/new-reports';
import { API_KEY, call, makeContext, makeStore, stubApi } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const DOMAIN_PROPS = { accountId: '1473', domainId: '16' };
const DOMAIN_PATH = '/accounts/1473/domains/16';
const LISTED_DOMAIN = {
  id: 2596,
  user_id: 1,
  address: 'example.com',
  slug: 'example-com',
  rua_report: true,
  ruf_report: true,
  mta_sts_report: null,
  dmarc_status: 'dmarc_record_published',
  mta_sts_status: 'mta_sts_inactive',
  parked_domain: false,
  created_at: '2022-04-15T11:05:05.212Z',
  updated_at: '2023-04-06T16:00:26.839Z',
  tags: [
    { id: 2, name: 'Client-A', color: '#10B981' },
    { id: 3, name: 'Enterprise', color: '#F59E0B' },
  ],
  dmarc_record: 'v=DMARC1; sp=none; p=reject; rua=mailto:rua@dmarcinput.com',
  dmarc_record_errors: null,
  spf_record: 'v=spf1 include:_spf.google.com -all',
};
const DOMAIN_ROW = {
  id: 2596,
  address: 'example.com',
  slug: 'example-com',
  dmarc_status: 'dmarc_record_published',
  mta_sts_status: 'mta_sts_inactive',
  rua_report: true,
  ruf_report: true,
  mta_sts_report: null,
  parked_domain: false,
  dmarc_record: 'v=DMARC1; sp=none; p=reject; rua=mailto:rua@dmarcinput.com',
  dmarc_record_errors: null,
  spf_record: 'v=spf1 include:_spf.google.com -all',
  user_id: 1,
  created_at: '2022-04-15T11:05:05.212Z',
  updated_at: '2023-04-06T16:00:26.839Z',
  dmarc_policy: 'reject',
  tags: 'Client-A, Enterprise',
};

function aggregateReport({ id, createdAt }: { id: number; createdAt: string }) {
  return {
    id,
    raw_xml: '<?xml version="1.0"?>...',
    org_name: 'google.com',
    email: 'noreply-dmarc-support@google.com',
    extra_contact_info: 'https://support.google.com/a/answer/2466580',
    report_id: `r${id}`,
    date_begin: '2026-12-06T00:00:00.000Z',
    date_end: '2026-12-06T23:59:59.000Z',
    policy_domain: 'example.com',
    dkim_alignment: 'r',
    spf_alignment: 'r',
    domain_policy: 'reject',
    subdomain_policy: 'reject',
    percentage: 100,
    domain_id: 16,
    created_at: createdAt,
    updated_at: createdAt,
    records_count: null,
    report_email_message_id: null,
  };
}

function failureReport({ id, createdAt }: { id: number; createdAt: string }) {
  return {
    id,
    domain_id: 16,
    raw_report: 'Feedback-Type: auth-failure\r\nSource-IP: 10.10.10.10\r\n',
    raw_original_message: 'Return-Path: <>\r\n\r\nSecret body',
    subject: 'Rent Reminder',
    feedback_type: 'auth-failure',
    user_agent: 'Lua/1.0',
    auth_failure: '',
    arrival_date: '2026-12-07T02:09:09.000Z',
    from_address: 'sender@example.com',
    message_id: '<1@example.com>',
    delivery_result: 'delivered',
    original_rcpt_to: 'recipient@example.net',
    reporting_mta: '',
    reported_domain: 'example.com',
    reported_uri: '',
    removal_recipient: '',
    created_at: createdAt,
    updated_at: createdAt,
    report_email_message_id: null,
    original_message_date: null,
    ip_address_id: 2,
  };
}

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const all = Object.values(dmarcReport.actions());
    expect(all.some((action) => action.name === 'custom_api_call')).toBe(true);
    const actions = all.filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'add_domain',
      'find_aggregate_reports',
      'find_alerts',
      'find_domains',
      'find_failure_reports',
      'get_alignment_failures',
      'get_compliance_summary',
      'get_compliance_trend',
      'get_domain',
      'get_report_stats',
      'get_top_sources',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
      expect(action.aiMetadata?.idempotent, action.name).toBe(action.name !== 'add_domain');
    }
    expect(actions.filter((action) => action.classification !== 'READ' && action.classification !== 'SEARCH').map((action) => [action.name, action.classification])).toEqual([
      ['add_domain', 'WRITE'],
    ]);
    const triggers = Object.values(dmarcReport.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual(['new_aggregate_report', 'new_failure_report']);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description?.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toMatchObject({ id: 1, domain_id: 1, created_at: expect.any(String) });
    }
  });
});

describe('connection', () => {
  it('checks the token with one read of the accounts, sent as Token token=', async () => {
    const calls = stubApi({ 'GET /accounts': { owned_accounts: [], accounts: [] } });
    expect(await call({ fn: dmarcReportAuth.validate, ctx: { auth: ` ${API_KEY} ` } })).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['authorization']).toBe(`Token token=${API_KEY}`);
  });

  it('says where to make a token when DMARC Report rejects it', async () => {
    stubApi({ 'GET /accounts': { status: 401, body: { error: 'Unauthorized' } } });
    expect(await call({ fn: dmarcReportAuth.validate, ctx: { auth: 'wrong' } })).toEqual({
      valid: false,
      error: 'DMARC Report did not accept the API token. Create one in app.dmarcreport.com: open the profile menu, choose API Tokens, then New Api Token.',
    });
  });
});

describe('dropdowns', () => {
  const accountOptions = getDomainAction.props.accountId.options;
  const domainOptions = getDomainAction.props.domainId.options;
  const auth = { secret_text: API_KEY };

  it('lists owned and shared accounts by title, each once', async () => {
    const calls = stubApi({
      'GET /accounts': {
        owned_accounts: [{ id: 1462, title: 'Default', slug: 'default' }],
        accounts: [
          { id: 1487, title: 'Client team', slug: 'client-team' },
          { id: 1462, title: 'Default', slug: 'default' },
        ],
      },
    });
    expect(await call({ fn: accountOptions, ctx: { auth } })).toEqual({
      disabled: false,
      options: [
        { label: 'Default', value: '1462' },
        { label: 'Client team', value: '1487' },
      ],
    });
    expect(calls[0].headers['authorization']).toBe(`Token token=${API_KEY}`);
  });

  it('explains an empty or failed account list instead of throwing', async () => {
    expect(await call({ fn: accountOptions, ctx: {} })).toEqual({ options: [], disabled: true, placeholder: 'Please connect your account first' });
    stubApi({ 'GET /accounts': { status: 403, body: {} } });
    expect(await call({ fn: accountOptions, ctx: { auth } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'DMARC Report did not allow this. Check the privileges of the API token under API Tokens in app.dmarcreport.com.',
    });
  });

  it('lists the domains of the chosen account by address', async () => {
    expect(await call({ fn: domainOptions, ctx: { auth } })).toEqual({ options: [], disabled: true, placeholder: 'Please select an account first' });
    const calls = stubApi({ 'GET /accounts/1473/domains.json': { domains: [LISTED_DOMAIN] } });
    expect(await call({ fn: domainOptions, ctx: { auth, accountId: '1473' } })).toEqual({ disabled: false, options: [{ label: 'example.com', value: '2596' }] });
    expect(calls).toHaveLength(1);
  });

  it('shows the start and end date only for custom dates', async () => {
    const customDates = getReportStatsAction.props.customDates.props;
    expect(await call({ fn: customDates, ctx: { period: 'last_7_days' } })).toEqual({});
    expect(Object.keys(Object(await call({ fn: customDates, ctx: { period: 'custom' } })))).toEqual(['startDate', 'endDate']);
    expect(getReportStatsAction.props.period.options.options.map((option) => option.value)).toEqual(['last_7_days', 'last_10_days', 'last_15_days', 'last_30_days', 'custom']);
    expect(getComplianceTrendAction.props.period.options.options.map((option) => option.value)).toContain('last_90_days');
  });
});

describe('domains', () => {
  const ACCOUNTS = {
    owned_accounts: [{ id: 1462, title: 'Default', slug: 'default' }],
    accounts: [
      { id: 1473, title: 'Client team', slug: 'my-team' },
      { id: 1462, title: 'Default', slug: 'default' },
    ],
  };

  it('find_domains reads the domains of every owned and shared account, one after the other, with the account on each row', async () => {
    const calls = stubApi({
      'GET /accounts': ACCOUNTS,
      'GET /accounts/1462/domains.json': { domains: [LISTED_DOMAIN] },
      'GET /accounts/1473/domains.json': { domains: [{ ...LISTED_DOMAIN, id: 2503, tags: [], dmarc_record: null }, LISTED_DOMAIN] },
    });
    const result = await call({ fn: findDomainsAction.run, ctx: makeContext({}) });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['GET /accounts', 'GET /accounts/1462/domains.json', 'GET /accounts/1473/domains.json']);
    expect(result).toEqual([
      { account_id: 1462, account_name: 'Default', ...DOMAIN_ROW },
      { account_id: 1473, account_name: 'Client team', ...DOMAIN_ROW, id: 2503, tags: '', dmarc_record: null, dmarc_policy: null },
      { account_id: 1473, account_name: 'Client team', ...DOMAIN_ROW },
    ]);
  });

  it.each([['1473'], ['my-team']])('find_domains reads only the chosen account %s, with the same columns', async (accountId) => {
    const calls = stubApi({ 'GET /accounts': ACCOUNTS, 'GET /accounts/1473/domains.json': { domains: [LISTED_DOMAIN] } });
    expect(await call({ fn: findDomainsAction.run, ctx: makeContext({ props: { accountId } }) })).toEqual([{ account_id: 1473, account_name: 'Client team', ...DOMAIN_ROW }]);
    expect(calls).toHaveLength(2);
  });

  it('find_domains still reads a chosen account that the account list does not name', async () => {
    stubApi({ 'GET /accounts': ACCOUNTS, 'GET /accounts/9999/domains.json': { domains: [LISTED_DOMAIN] } });
    expect(await call({ fn: findDomainsAction.run, ctx: makeContext({ props: { accountId: '9999' } }) })).toEqual([{ account_id: '9999', account_name: null, ...DOMAIN_ROW }]);
  });

  it('get_domain adds the parsed DMARC record, the SPF tree and the hosted flags', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}.json`]: {
        ...LISTED_DOMAIN,
        hosted_dmarc: true,
        hosted_mta_sts: false,
        dmarc_record_parsed: { policy: 'quarantine', subdomain_policy: 'reject', pct: '100', rua: 'mailto:rua@dmarcinput.com', ruf: null, adkim: 'r', aspf: 's' },
        spf_tree: { directive: 'v=spf1', includes: [{ host: '_spf.google.com' }, { host: 'mailgun.org' }], qualifier: '~all' },
        spf_dns_queries: 6,
        hosted_services: { dmarc: { enabled: true } },
      },
    });
    const result = await call({ fn: getDomainAction.run, ctx: makeContext({ props: DOMAIN_PROPS }) });
    expect(calls[0].query).toEqual({});
    expect(result).toEqual({
      ...DOMAIN_ROW,
      dmarc_policy: 'quarantine',
      dmarc_subdomain_policy: 'reject',
      dmarc_pct: '100',
      dmarc_rua: 'mailto:rua@dmarcinput.com',
      dmarc_ruf: null,
      dmarc_adkim: 'r',
      dmarc_aspf: 's',
      spf_dns_queries: 6,
      spf_includes: '_spf.google.com, mailgun.org',
      spf_qualifier: '~all',
      hosted_dmarc: true,
      hosted_mta_sts: false,
    });
  });

  it('add_domain posts the domain with both report switches and nothing it was not given', async () => {
    const calls = stubApi({ 'POST /accounts/1473/domains.json': { status: 201, body: { ...LISTED_DOMAIN, parked_domain_credits: null } } });
    const result = await call({
      fn: addDomainAction.run,
      ctx: makeContext({ props: { accountId: '1473', address: ' example.com ', ruaReport: true, rufReport: false } }),
    });
    expect(calls[0].headers['authorization']).toBe(`Token token=${API_KEY}`);
    expect(calls[0].body).toEqual({ domain: { address: 'example.com', rua_report: true, ruf_report: false } });
    expect(result).toEqual({ ...DOMAIN_ROW, parked_domain_credits: null, parked_domain_status: null });
  });

  it('add_domain sends the advanced switches when they are set, and refuses an empty name', async () => {
    const calls = stubApi({ 'POST /accounts/1473/domains.json': { status: 201, body: LISTED_DOMAIN } });
    await call({
      fn: addDomainAction.run,
      ctx: makeContext({ props: { accountId: '1473', address: 'parked.example', ruaReport: true, rufReport: true, mtaStsReport: true, parkedDomain: true } }),
    });
    expect(calls[0].body).toEqual({ domain: { address: 'parked.example', rua_report: true, ruf_report: true, mta_sts_report: true, parked_domain: true } });
    await expect(call({ fn: addDomainAction.run, ctx: makeContext({ props: { accountId: '1473', address: ' ' } }) })).rejects.toThrow('Domain Name is required.');
    await expect(call({ fn: addDomainAction.run, ctx: makeContext({ props: { address: 'example.com' } }) })).rejects.toThrow('Account is required.');
    expect(calls).toHaveLength(1);
  });
});

describe('compliance and stats', () => {
  it('get_compliance_summary returns the totals and one row per domain', async () => {
    const calls = stubApi({
      'GET /accounts/1473/compliance_summary': {
        account_id: 1473,
        account_name: 'My Company',
        period: { start_date: '2026-05-01', end_date: '2026-05-31', days: 30 },
        total_domains: 2,
        active_domains: 1,
        total_email_volume: 8800,
        overall_compliance_rate: 94.2,
        policy_distribution: { none: 1, quarantine: 0, reject: 1, not_set: 0 },
        grade_distribution: { A: 1, B: 0, C: 1, D: 0, F: 0 },
        domains_needing_attention: [],
        domains: [
          { id: 101, address: 'example.com', policy: 'none', compliance_rate: 96.5, volume: 8500, grade: 'C', ready_to_advance: true, advance_to: 'quarantine', readiness_note: 'ready' },
          { id: 104, address: 'support.example.com', policy: 'reject', compliance_rate: 99.5, volume: 300, grade: 'A', ready_to_advance: false, at_max_protection: true, readiness_note: 'done' },
        ],
      },
    });
    const result = await call({ fn: getComplianceSummaryAction.run, ctx: makeContext({ props: { accountId: '1473', days: 400 } }) });
    expect(calls[0].query).toEqual({ days: '90' });
    expect(result).toEqual({
      account_id: 1473,
      account_name: 'My Company',
      period_start_date: '2026-05-01',
      period_end_date: '2026-05-31',
      period_days: 30,
      total_domains: 2,
      active_domains: 1,
      total_email_volume: 8800,
      overall_compliance_rate: 94.2,
      policy_none_domains: 1,
      policy_quarantine_domains: 0,
      policy_reject_domains: 1,
      policy_not_set_domains: 0,
      grade_a_domains: 1,
      grade_b_domains: 0,
      grade_c_domains: 1,
      grade_d_domains: 0,
      grade_f_domains: 0,
      domains: [
        { id: 101, address: 'example.com', policy: 'none', compliance_rate: 96.5, volume: 8500, grade: 'C', ready_to_advance: true, advance_to: 'quarantine', readiness_note: 'ready', at_max_protection: false },
        { id: 104, address: 'support.example.com', policy: 'reject', compliance_rate: 99.5, volume: 300, grade: 'A', ready_to_advance: false, advance_to: null, readiness_note: 'done', at_max_protection: true },
      ],
    });
  });

  it('get_report_stats sends a preset as filter and custom dates as q[start_date] and q[end_date]', async () => {
    const stats = { compliant: 4174, non_compliant: 166, forwarded: 1, total: 4355, none: 4188, quarantine: 1, reject: 166, spf_count: 4188, dkim_count: 3902, reject_count: 166 };
    const calls = stubApi({ [`GET ${DOMAIN_PATH}/agg_reports/agg_report_stats`]: stats });
    expect(await call({ fn: getReportStatsAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_7_days' } }) })).toEqual(stats);
    expect(calls[0].query).toEqual({ filter: 'last_7_days' });
    await call({
      fn: getReportStatsAction.run,
      ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'custom', customDates: { startDate: '2026-05-01', endDate: '2026-05-31T23:00:00.000Z' } } }),
    });
    expect(calls[1].query).toEqual({ 'q[start_date]': '2026-05-01', 'q[end_date]': '2026-05-31' });
  });

  it.each([[{ startDate: '2026-05-01' }], [{ startDate: 'May 1', endDate: '2026-05-31' }], [undefined]])('get_report_stats refuses custom dates %j before calling DMARC Report', async (customDates) => {
    const calls = stubApi({});
    await expect(call({ fn: getReportStatsAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'custom', customDates } }) })).rejects.toThrow(
      'Custom dates need a Start Date and an End Date written as YYYY-MM-DD'
    );
    expect(calls).toHaveLength(0);
  });

  it('get_top_sources caps the limit at 50 and returns one row per sender', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports/top_sources`]: {
        domain: 'example.com',
        period: { start_date: '2026-05-01', end_date: '2026-05-31' },
        total_sources: 2,
        sources: [
          { source: 'google.com', total: 450, compliant: 448, non_compliant: 2, compliance_rate: 99.6 },
          { source: 'Unknown', total: 45, compliant: 0, non_compliant: 45, compliance_rate: 0 },
        ],
      },
    });
    const result = await call({ fn: getTopSourcesAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_30_days', limit: 80 } }) });
    expect(calls[0].query).toEqual({ filter: 'last_30_days', limit: '50' });
    expect(result).toEqual({
      domain: 'example.com',
      period_start_date: '2026-05-01',
      period_end_date: '2026-05-31',
      total_sources: 2,
      sources: [
        { source: 'google.com', total: 450, compliant: 448, non_compliant: 2, compliance_rate: 99.6 },
        { source: 'Unknown', total: 45, compliant: 0, non_compliant: 45, compliance_rate: 0 },
      ],
    });
  });

  it('get_alignment_failures asks for 20 senders by default', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports/alignment_failures`]: {
        domain: 'example.com',
        period: { start_date: '2026-05-01', end_date: '2026-05-31' },
        total_failure_sources: 1,
        total_failure_count: 45,
        failures: [{ source: 'Unknown', failure_count: 45, percentage_of_total_failures: 100 }],
      },
    });
    const result = await call({
      fn: getAlignmentFailuresAction.run,
      ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'custom', customDates: { startDate: '2026-05-01', endDate: '2026-05-31' } } }),
    });
    expect(calls[0].query).toEqual({ 'q[start_date]': '2026-05-01', 'q[end_date]': '2026-05-31', limit: '20' });
    expect(result).toMatchObject({ total_failure_sources: 1, total_failure_count: 45, failures: [{ source: 'Unknown', failure_count: 45, percentage_of_total_failures: 100 }] });
  });

  it('get_compliance_trend returns the period totals and one row per day', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports/trends`]: {
        domain: 'example.com',
        period: { start_date: '2026-05-01', end_date: '2026-05-02' },
        data_points: [
          { date: '2026-05-01', compliant: 145, non_compliant: 12, forwarded: 3, total: 160, compliance_rate: 90.6 },
          { date: '2026-05-02', compliant: 152, non_compliant: 8, forwarded: 2, total: 162, compliance_rate: 93.8 },
        ],
        summary: { total_days: 2, total_volume: 322, total_compliant: 297, total_non_compliant: 20, total_forwarded: 5, overall_compliance_rate: 92.2 },
      },
    });
    const result = await call({ fn: getComplianceTrendAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_90_days' } }) });
    expect(calls[0].query).toEqual({ filter: 'last_90_days' });
    expect(result).toEqual({
      domain: 'example.com',
      period_start_date: '2026-05-01',
      period_end_date: '2026-05-02',
      total_days: 2,
      total_volume: 322,
      total_compliant: 297,
      total_non_compliant: 20,
      total_forwarded: 5,
      overall_compliance_rate: 92.2,
      data_points: [
        { date: '2026-05-01', compliant: 145, non_compliant: 12, forwarded: 3, total: 160, compliance_rate: 90.6 },
        { date: '2026-05-02', compliant: 152, non_compliant: 8, forwarded: 2, total: 162, compliance_rate: 93.8 },
      ],
    });
  });
});

describe('reports and alerts', () => {
  it('find_aggregate_reports filters by day, reads pages until the limit and leaves the raw XML out', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: (request: { query: Record<string, string> }) => ({
        reports: [1, 2].map((n) => aggregateReport({ id: Number(request.query['page']) * 10 + n, createdAt: '2026-12-07T03:00:00.000Z' })),
        meta: { total_reports: 6, current_page: Number(request.query['page']), per_page: 2, total_pages: 3 },
      }),
    });
    const result = await call({
      fn: findAggregateReportsAction.run,
      ctx: makeContext({ props: { ...DOMAIN_PROPS, from: '2026-12-01T08:00:00.000Z', to: '2026-12-07T08:00:00.000Z', limit: 3 } }),
    });
    expect(calls.map((item) => item.query)).toEqual([
      { 'q[date_begin_gteq]': '2026-12-01', 'q[date_begin_lteq]': '2026-12-07', page: '1', per: '3' },
      { 'q[date_begin_gteq]': '2026-12-01', 'q[date_begin_lteq]': '2026-12-07', page: '2', per: '3' },
    ]);
    expect(Array.isArray(result) ? result.map((row) => row.id) : result).toEqual([11, 12, 21]);
    expect(Array.isArray(result) ? result[0] : result).toEqual({
      id: 11,
      report_id: 'r11',
      org_name: 'google.com',
      email: 'noreply-dmarc-support@google.com',
      extra_contact_info: 'https://support.google.com/a/answer/2466580',
      date_begin: '2026-12-06T00:00:00.000Z',
      date_end: '2026-12-06T23:59:59.000Z',
      policy_domain: 'example.com',
      domain_policy: 'reject',
      subdomain_policy: 'reject',
      dkim_alignment: 'r',
      spf_alignment: 'r',
      percentage: 100,
      records_count: null,
      report_email_message_id: null,
      domain_id: 16,
      created_at: '2026-12-07T03:00:00.000Z',
      updated_at: '2026-12-07T03:00:00.000Z',
    });
  });

  it('find_aggregate_reports stops after one page when DMARC Report has no more, with 25 as the default limit', async () => {
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: { reports: [aggregateReport({ id: 1, createdAt: '2026-12-07T03:00:00.000Z' })], meta: { total_reports: 1, current_page: 1, per_page: 25, total_pages: 1 } },
    });
    expect(await call({ fn: findAggregateReportsAction.run, ctx: makeContext({ props: DOMAIN_PROPS }) })).toHaveLength(1);
    expect(calls.map((item) => item.query)).toEqual([{ page: '1', per: '25' }]);
  });

  it.each([
    ['a plain list, as the API documentation shows', (reports: unknown[]) => reports],
    ['a list under forensic_reports, as the DMARC Report MCP server reads it', (reports: unknown[]) => ({ forensic_reports: reports })],
  ])('find_failure_reports reads %s', async (_, wrap) => {
    const report = failureReport({ id: 7, createdAt: '2026-12-07T02:12:00.000Z' });
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/forensic_reports.json`]: {
        reports: wrap([report, { ...report, id: 8, ip_address_id: undefined, ip_address: { id: 3, sane_source_ip: '10.10.10.10', country: 'ro', ptr: null } }]),
        meta: { total_reports: 2, current_page: 1, per_page: 25, total_pages: 1 },
      },
    });
    const result = await call({
      fn: findFailureReportsAction.run,
      ctx: makeContext({ props: { ...DOMAIN_PROPS, from: '2026-12-01T08:00:00.000Z', limit: 5000 } }),
    });
    expect(calls[0].query).toEqual({ 'q[created_at_gteq]': '2026-12-01T08:00:00.000Z', page: '1', per: '100' });
    expect(result).toEqual([
      expect.objectContaining({ id: 7, subject: 'Rent Reminder', raw_report: report.raw_report, ip_address_id: 2, source_ip: null, source_country: null, source_ptr: null }),
      expect.objectContaining({ id: 8, ip_address_id: 3, source_ip: '10.10.10.10', source_country: 'ro', source_ptr: null }),
    ]);
    expect(JSON.stringify(result)).not.toContain('Secret body');
  });

  it('find_alerts filters by active and type and flattens each rule', async () => {
    const calls = stubApi({
      'GET /accounts/1473/alerts': {
        total: 2,
        alerts: [
          {
            id: 5,
            name: 'Volume spike',
            active: true,
            alert_type: 'metric',
            notification_emails: ['ops@example.com', 'it@example.com'],
            last_sent_at: null,
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-02T00:00:00.000Z',
            domains_count: 3,
            metric_config: { metric_type: 'emails_reported', threshold: 1000, time_period: 1, time_unit: 'day' },
          },
          { id: 6, name: 'DMARC changed', active: true, alert_type: 'event', notification_emails: [], last_sent_at: '2026-03-01T00:00:00.000Z', domains_count: 1, event_config: { event_type: 'dmarc_changed' } },
        ],
      },
    });
    const result = await call({ fn: findAlertsAction.run, ctx: makeContext({ props: { accountId: '1473', activeOnly: true, alertType: 'metric' } }) });
    expect(calls[0].query).toEqual({ active: 'true', alert_type: 'metric' });
    expect(result).toEqual([
      {
        id: 5,
        name: 'Volume spike',
        active: true,
        alert_type: 'metric',
        notification_emails: 'ops@example.com, it@example.com',
        domains_count: 3,
        last_sent_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-02T00:00:00.000Z',
        metric_type: 'emails_reported',
        metric_threshold: 1000,
        event_type: null,
      },
      {
        id: 6,
        name: 'DMARC changed',
        active: true,
        alert_type: 'event',
        notification_emails: '',
        domains_count: 1,
        last_sent_at: '2026-03-01T00:00:00.000Z',
        created_at: null,
        updated_at: null,
        metric_type: null,
        metric_threshold: null,
        event_type: 'dmarc_changed',
      },
    ]);
    await call({ fn: findAlertsAction.run, ctx: makeContext({ props: { accountId: '1473', activeOnly: false } }) });
    expect(calls[1].query).toEqual({});
  });
});

describe('errors from DMARC Report', () => {
  it.each([
    [{ status: 401, body: { status: 401, message: 'Not authorized' } }, 'DMARC Report did not accept the API token. Create one in app.dmarcreport.com'],
    [{ status: 403, body: { status: 403, error: 'forbidden', message: 'Forbidden' } }, 'DMARC Report did not allow this: Forbidden. Check the privileges of the API token under API Tokens in app.dmarcreport.com.'],
    [{ status: 404, body: {} }, 'DMARC Report could not find that. Check that the account and domain still exist and that the API token can reach them.'],
    [{ status: 422, body: { errors: { address: ['has already been taken', 'is invalid'] } } }, 'DMARC Report refused the request: address has already been taken, is invalid.'],
    [{ status: 422, body: { errors: ['Address has already been taken'] } }, 'DMARC Report refused the request: Address has already been taken.'],
    [{ status: 422, body: { message: 'Parked domain quota exceeded.' } }, 'DMARC Report refused the request: Parked domain quota exceeded.'],
    [{ status: 500, body: 'oops' }, 'DMARC Report answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /accounts/1473/domains.json': reply });
    const failure = call({ fn: addDomainAction.run, ctx: makeContext({ props: { accountId: '1473', address: 'example.com', ruaReport: true, rufReport: true } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe('rate limit', () => {
  const LIMITED = { status: 429, body: { status: 429, error: 'rate_limited', message: 'Too many requests. Try again later.', retry_after: 2 } };
  const STATS_KEY = `GET ${DOMAIN_PATH}/agg_reports/agg_report_stats`;

  function limitedTimes({ times, reply }: { times: number; reply: unknown }) {
    const state = { seen: 0 };
    return () => {
      state.seen += 1;
      return state.seen <= times ? reply : { total: 5 };
    };
  }

  it('waits the seconds DMARC Report asks for and tries again', async () => {
    const wait = vi.spyOn(dmarcReportApi, 'wait').mockResolvedValue(undefined);
    const calls = stubApi({ [STATS_KEY]: limitedTimes({ times: 2, reply: LIMITED }) });
    const result = await call({ fn: getReportStatsAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_7_days' } }) });
    expect(result).toMatchObject({ total: 5 });
    expect(calls).toHaveLength(3);
    expect(wait.mock.calls).toEqual([[2000], [2000]]);
  });

  it.each([
    [{ retry_after: 600 }, 15],
    [{}, 3],
  ])('gives up after four tries with body %j, saying how long to wait', async (body, seconds) => {
    const wait = vi.spyOn(dmarcReportApi, 'wait').mockResolvedValue(undefined);
    const calls = stubApi({ [STATS_KEY]: { status: 429, body } });
    await expect(call({ fn: getReportStatsAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_7_days' } }) })).rejects.toThrow(
      `DMARC Report rate limit reached and it stayed busy after 4 tries. Try again in ${seconds} seconds.`
    );
    expect(calls).toHaveLength(4);
    expect(wait.mock.calls).toEqual([[seconds * 1000], [seconds * 1000], [seconds * 1000]]);
  });

  it('keeps paging through reports when one page is rate limited', async () => {
    vi.spyOn(dmarcReportApi, 'wait').mockResolvedValue(undefined);
    const state = { limited: false };
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: (request: { query: Record<string, string> }) => {
        if (request.query['page'] === '2' && !state.limited) {
          state.limited = true;
          return LIMITED;
        }
        return {
          reports: [aggregateReport({ id: Number(request.query['page']), createdAt: '2026-12-07T03:00:00.000Z' })],
          meta: { total_reports: 2, current_page: Number(request.query['page']), per_page: 1, total_pages: 2 },
        };
      },
    });
    expect(await call({ fn: findAggregateReportsAction.run, ctx: makeContext({ props: DOMAIN_PROPS }) })).toHaveLength(2);
    expect(calls.map((item) => item.query['page'])).toEqual(['1', '2', '2']);
  });
});

describe('a domain with no reports', () => {
  const NO_REPORTS = { status: 404, body: { status: 404, message: 'Reports not found for this domain example.com.' } };

  it.each([
    ['find_aggregate_reports', findAggregateReportsAction.run, 'agg_reports.json'],
    ['find_failure_reports', findFailureReportsAction.run, 'forensic_reports.json'],
  ])('%s returns an empty list instead of failing', async (_, run, file) => {
    stubApi({ [`GET ${DOMAIN_PATH}/${file}`]: NO_REPORTS });
    expect(await call({ fn: run, ctx: makeContext({ props: DOMAIN_PROPS }) })).toEqual([]);
  });

  it.each([
    ['new_aggregate_report', newAggregateReportTrigger, 'agg_reports.json'],
    ['new_failure_report', newFailureReportTrigger, 'forensic_reports.json'],
  ])('%s polls and tests without failing', async (_, trigger, file) => {
    const store = makeStore();
    store.data.set('lastPoll', 1000);
    stubApi({ [`GET ${DOMAIN_PATH}/${file}`]: NO_REPORTS });
    expect(await call({ fn: trigger.run, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) })).toEqual([]);
    expect(await call({ fn: trigger.test, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) })).toEqual([]);
    expect(store.data.get('lastPoll')).toBe(1000);
  });

  it('keeps the pages already read when a later page says there are no reports', async () => {
    stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: (request: { query: Record<string, string> }) =>
        request.query['page'] === '1'
          ? { reports: [aggregateReport({ id: 1, createdAt: '2026-12-07T03:00:00.000Z' })], meta: { total_reports: 2, current_page: 1, per_page: 1, total_pages: 2 } }
          : NO_REPORTS,
    });
    expect(await call({ fn: findAggregateReportsAction.run, ctx: makeContext({ props: DOMAIN_PROPS }) })).toHaveLength(1);
  });

  it('still fails on any other 404', async () => {
    stubApi({ [`GET ${DOMAIN_PATH}/agg_reports.json`]: { status: 404, body: { status: 404, message: 'Not Found' } } });
    await expect(call({ fn: findAggregateReportsAction.run, ctx: makeContext({ props: DOMAIN_PROPS }) })).rejects.toThrow(
      'DMARC Report could not find that: Not Found. Check that the account and domain still exist and that the API token can reach them.'
    );
  });

  it('get_report_stats says there are no reports yet instead of blaming the account or domain', async () => {
    stubApi({ [`GET ${DOMAIN_PATH}/agg_reports/agg_report_stats`]: NO_REPORTS });
    await expect(call({ fn: getReportStatsAction.run, ctx: makeContext({ props: { ...DOMAIN_PROPS, period: 'last_7_days' } }) })).rejects.toThrow(
      /^DMARC Report has no reports for this domain yet\.$/
    );
  });
});

describe('triggers', () => {
  const NOW = new Date('2026-12-08T10:00:00.000Z');

  async function enabled({ trigger }: { trigger: { onEnable: unknown } }) {
    vi.useFakeTimers({ now: NOW });
    const store = makeStore();
    const calls = stubApi({});
    await call({ fn: trigger.onEnable, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) });
    expect(calls).toHaveLength(0);
    expect(store.data.get('lastPoll')).toBe(NOW.getTime());
    return store;
  }

  it('new_aggregate_report returns only reports received since the last check, newest first, and each one once', async () => {
    const store = await enabled({ trigger: newAggregateReportTrigger });
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: {
        reports: [
          aggregateReport({ id: 1, createdAt: '2026-12-08T09:59:00.000Z' }),
          aggregateReport({ id: 2, createdAt: '2026-12-08T10:01:00.000Z' }),
          aggregateReport({ id: 3, createdAt: '2026-12-08T10:03:00.000Z' }),
          aggregateReport({ id: 4, createdAt: 'not a date' }),
        ],
        meta: { total_reports: 4, current_page: 1, per_page: 100, total_pages: 1 },
      },
    });
    const ctx = makeContext({ props: DOMAIN_PROPS, extra: { store } });
    const result = await call({ fn: newAggregateReportTrigger.run, ctx });
    expect(calls[0].query).toEqual({ 'q[date_begin_gteq]': '2026-12-01', page: '1', per: '100' });
    expect(Array.isArray(result) ? result.map((row) => row.id) : result).toEqual([3, 2]);
    expect(Array.isArray(result) ? result[0] : result).not.toHaveProperty('raw_xml');
    expect(store.data.get('lastPoll')).toBe(Date.parse('2026-12-08T10:03:00.000Z'));
    expect(await call({ fn: newAggregateReportTrigger.run, ctx })).toEqual([]);
    expect(calls[1].query).toMatchObject({ 'q[date_begin_gteq]': '2026-12-01' });
  });

  it('new_aggregate_report reads every page of the window', async () => {
    const store = await enabled({ trigger: newAggregateReportTrigger });
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: (request: { query: Record<string, string> }) => ({
        reports: [aggregateReport({ id: Number(request.query['page']), createdAt: `2026-12-08T10:0${request.query['page']}:00.000Z` })],
        meta: { total_reports: 3, current_page: Number(request.query['page']), per_page: 1, total_pages: 3 },
      }),
    });
    const result = await call({ fn: newAggregateReportTrigger.run, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) });
    expect(calls.map((item) => item.query['page'])).toEqual(['1', '2', '3']);
    expect(result).toHaveLength(3);
  });

  it('new_failure_report asks only for reports received since the last check', async () => {
    const store = await enabled({ trigger: newFailureReportTrigger });
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/forensic_reports.json`]: {
        reports: [failureReport({ id: 9, createdAt: '2026-12-08T10:02:00.000Z' })],
        meta: { total_reports: 1, current_page: 1, per_page: 100, total_pages: 1 },
      },
    });
    const result = await call({ fn: newFailureReportTrigger.run, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) });
    expect(calls[0].query).toEqual({ 'q[created_at_gteq]': '2026-12-08T10:00:00.000Z', page: '1', per: '100' });
    expect(result).toEqual([expect.objectContaining({ id: 9, subject: 'Rent Reminder', from_address: 'sender@example.com', ip_address_id: 2, created_at: '2026-12-08T10:02:00.000Z' })]);
    expect(JSON.stringify(result)).not.toContain('Secret body');
  });

  it('test returns the five newest reports of the last 30 days without touching the stored time', async () => {
    vi.useFakeTimers({ now: NOW });
    const store = makeStore();
    const calls = stubApi({
      [`GET ${DOMAIN_PATH}/agg_reports.json`]: {
        reports: [1, 2, 3, 4, 5, 6, 7].map((n) => aggregateReport({ id: n, createdAt: `2026-12-0${n}T03:00:00.000Z` })),
        meta: { total_reports: 7, current_page: 1, per_page: 100, total_pages: 1 },
      },
    });
    const result = await call({ fn: newAggregateReportTrigger.test, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) });
    expect(calls[0].query).toMatchObject({ 'q[date_begin_gteq]': '2026-11-08' });
    expect(Array.isArray(result) ? result.map((row) => row.id) : result).toEqual([7, 6, 5, 4, 3]);
    expect(store.data.size).toBe(0);
  });

  it('needs a domain, and turning it off calls nothing', async () => {
    const store = await enabled({ trigger: newFailureReportTrigger });
    const calls = stubApi({});
    await expect(call({ fn: newFailureReportTrigger.run, ctx: makeContext({ props: { accountId: '1473' }, extra: { store } }) })).rejects.toThrow('Domain is required.');
    await call({ fn: newFailureReportTrigger.onDisable, ctx: makeContext({ props: DOMAIN_PROPS, extra: { store } }) });
    expect(calls).toHaveLength(0);
  });
});
