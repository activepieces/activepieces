import { dmarcReportApi } from './client';

export const dmarcReportRows = {
  pick,
  period,
  domain,
  aggregateReport,
  failureReport,
};

function pick({ item, keys }: { item: Record<string, unknown>; keys: readonly string[] }): Record<string, unknown> {
  return Object.fromEntries(keys.map((key) => [key, flat(item[key])]));
}

function period(body: Record<string, unknown>): Record<string, unknown> {
  const range = dmarcReportApi.isRecord(body['period']) ? body['period'] : {};
  return {
    period_start_date: flat(range['start_date']),
    period_end_date: flat(range['end_date']),
  };
}

function domain(item: Record<string, unknown>): Record<string, unknown> {
  const policy = /(?:^|;)\s*p=([a-z]+)/i.exec(dmarcReportApi.text(item['dmarc_record']) ?? '');
  return {
    ...pick({ item, keys: DOMAIN_KEYS }),
    dmarc_policy: policy === null ? null : policy[1].toLowerCase(),
    tags: dmarcReportApi
      .records(item['tags'])
      .flatMap((tag) => dmarcReportApi.text(tag['name']) ?? [])
      .join(', '),
  };
}

function aggregateReport(item: Record<string, unknown>): Record<string, unknown> {
  return pick({ item, keys: AGGREGATE_REPORT_KEYS });
}

function failureReport(item: Record<string, unknown>): Record<string, unknown> {
  const source = dmarcReportApi.isRecord(item['ip_address']) ? item['ip_address'] : {};
  return {
    ...pick({ item, keys: FAILURE_REPORT_KEYS }),
    ip_address_id: flat(item['ip_address_id'] ?? source['id']),
    source_ip: flat(source['sane_source_ip']),
    source_country: flat(source['country']),
    source_ptr: flat(source['ptr']),
  };
}

function flat(value: unknown): string | number | boolean | null {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === 'object' && item !== null ? JSON.stringify(item) : String(item))).join(', ');
  }
  return value === null || value === undefined ? null : JSON.stringify(value);
}

const DOMAIN_KEYS = [
  'id',
  'address',
  'slug',
  'dmarc_status',
  'mta_sts_status',
  'rua_report',
  'ruf_report',
  'mta_sts_report',
  'parked_domain',
  'dmarc_record',
  'dmarc_record_errors',
  'spf_record',
  'user_id',
  'created_at',
  'updated_at',
] as const;

const AGGREGATE_REPORT_KEYS = [
  'id',
  'report_id',
  'org_name',
  'email',
  'extra_contact_info',
  'date_begin',
  'date_end',
  'policy_domain',
  'domain_policy',
  'subdomain_policy',
  'dkim_alignment',
  'spf_alignment',
  'percentage',
  'records_count',
  'report_email_message_id',
  'domain_id',
  'created_at',
  'updated_at',
] as const;

const FAILURE_REPORT_KEYS = [
  'id',
  'domain_id',
  'subject',
  'from_address',
  'original_rcpt_to',
  'reported_domain',
  'feedback_type',
  'auth_failure',
  'delivery_result',
  'arrival_date',
  'original_message_date',
  'message_id',
  'user_agent',
  'reporting_mta',
  'reported_uri',
  'removal_recipient',
  'report_email_message_id',
  'raw_report',
  'created_at',
  'updated_at',
] as const;
