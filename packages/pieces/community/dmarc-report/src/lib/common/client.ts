import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const dmarcReportApi = {
  BASE_URL: 'https://api.dmarcreport.com/v2',
  authHeader,
  call,
  list,
  accounts,
  wait,
  accountPath,
  domainPath,
  isRecord,
  records,
  text,
  day,
  clamp,
};

function authHeader(apiKey: string): Record<string, string> {
  return { Authorization: `Token token=${apiKey.trim()}` };
}

function call(request: ApiRequest): Promise<unknown> {
  return send({ request, attempt: 1 });
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function accounts({ apiKey }: { apiKey: string }): Promise<Record<string, unknown>[]> {
  const body = await call({ apiKey, method: HttpMethod.GET, path: '/accounts' });
  const result = isRecord(body) ? body : {};
  const seen = new Set<string>();
  return [...records(result['owned_accounts']), ...records(result['accounts'])].filter((account) => {
    const id = text(account['id']);
    if (id === undefined || seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
}

async function list({
  apiKey,
  path,
  query,
  limit,
}: {
  apiKey: string;
  path: string;
  query: Record<string, string>;
  limit: number;
}): Promise<Record<string, unknown>[]> {
  const collected: Record<string, unknown>[] = [];
  for (let page = 1; collected.length < limit; page++) {
    const body = await call({
      apiKey,
      method: HttpMethod.GET,
      path,
      query: { ...query, page: String(page), per: String(Math.min(limit, PAGE_SIZE)) },
    }).catch((error: unknown) => {
      if (error instanceof DmarcReportApiError && error.noReports) {
        return {};
      }
      throw error;
    });
    const result = isRecord(body) ? body : {};
    const reports = isRecord(result['reports']) ? records(result['reports']['forensic_reports']) : records(result['reports']);
    collected.push(...reports);
    const meta = isRecord(result['meta']) ? result['meta'] : {};
    const totalPages = meta['total_pages'];
    if (reports.length === 0 || typeof totalPages !== 'number' || page >= totalPages) {
      break;
    }
  }
  return collected.slice(0, limit);
}

function accountPath({ accountId }: { accountId: unknown }): string {
  const account = text(accountId);
  if (account === undefined) {
    throw new Error('Account is required.');
  }
  return `/accounts/${encodeURIComponent(account)}`;
}

function domainPath({ accountId, domainId }: { accountId: unknown; domainId: unknown }): string {
  const domain = text(domainId);
  if (domain === undefined) {
    throw new Error('Domain is required.');
  }
  return `${accountPath({ accountId })}/domains/${encodeURIComponent(domain)}`;
}

async function send({ request, attempt }: { request: ApiRequest; attempt: number }): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method: request.method,
      url: `${dmarcReportApi.BASE_URL}${request.path}`,
      headers: authHeader(request.apiKey),
      queryParams: request.query,
      body: request.body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    const { status, body } = error.response;
    if (status === 429 && attempt < MAX_ATTEMPTS) {
      await dmarcReportApi.wait(retryAfterSeconds(body) * 1000);
      return send({ request, attempt: attempt + 1 });
    }
    throw new DmarcReportApiError({
      message: describeFailure({ status, body }),
      status,
      noReports: hasNoReports({ status, body }),
    });
  }
}

function retryAfterSeconds(body: unknown): number {
  const seconds = isRecord(body) ? body['retry_after'] : undefined;
  return typeof seconds === 'number' && Number.isFinite(seconds) ? Math.min(Math.max(seconds, 1), MAX_RETRY_AFTER_SECONDS) : DEFAULT_RETRY_AFTER_SECONDS;
}

function hasNoReports({ status, body }: { status: number; body: unknown }): boolean {
  return status === 404 && reasons(body).some((reason) => reason.startsWith('Reports not found'));
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  if (status === 401) {
    return 'DMARC Report did not accept the API token. Create one in app.dmarcreport.com: open the profile menu, choose API Tokens, then New Api Token.';
  }
  if (status === 429) {
    return `DMARC Report rate limit reached and it stayed busy after ${MAX_ATTEMPTS} tries. Try again in ${retryAfterSeconds(body)} seconds.`;
  }
  if (hasNoReports({ status, body })) {
    return 'DMARC Report has no reports for this domain yet.';
  }
  const reason = reasons(body).join(' ').replace(/\.$/, '');
  const detail = reason.length > 0 ? `: ${reason}` : '';
  if (status === 403) {
    return `DMARC Report did not allow this${detail}. Check the privileges of the API token under API Tokens in app.dmarcreport.com.`;
  }
  if (status === 404) {
    return `DMARC Report could not find that${detail}. Check that the account and domain still exist and that the API token can reach them.`;
  }
  if (reason.length > 0) {
    return `DMARC Report refused the request: ${reason}.`;
  }
  return `DMARC Report answered with HTTP ${status}.`;
}

function reasons(body: unknown): string[] {
  if (!isRecord(body)) {
    return [];
  }
  const errors = body['errors'];
  if (Array.isArray(errors)) {
    return errors.flatMap((item) => text(item) ?? []);
  }
  if (isRecord(errors)) {
    return Object.entries(errors).map(([field, value]) => `${field} ${Array.isArray(value) ? value.join(', ') : String(value)}.`);
  }
  return [body['message'], body['error']].flatMap((item) => (typeof item === 'string' ? text(item) ?? [] : [])).slice(0, 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function day(value: unknown): string | undefined {
  const match = /^\d{4}-\d{2}-\d{2}/.exec(text(value) ?? '');
  return match === null ? undefined : match[0];
}

function clamp({ value, max, fallback }: { value: unknown; max: number; fallback: number }): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), max) : fallback;
}

const REQUEST_TIMEOUT_MS = 30000;
const PAGE_SIZE = 100;
const MAX_ATTEMPTS = 4;
const DEFAULT_RETRY_AFTER_SECONDS = 3;
const MAX_RETRY_AFTER_SECONDS = 15;

type ApiRequest = {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
};

export class DmarcReportApiError extends Error {
  readonly status: number;
  readonly noReports: boolean;

  constructor({ message, status, noReports }: { message: string; status: number; noReports: boolean }) {
    super(message);
    this.name = 'DmarcReportApiError';
    this.status = status;
    this.noReports = noReports;
  }
}
