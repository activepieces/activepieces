import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const castmagicApi = {
  BASE_URL: 'https://app.castmagic.io/v1',
  call,
  putBytes,
  waitUntil,
  isRecord,
  records,
  text,
  strings,
};

async function call({
  apiKey,
  method,
  path,
  query,
  body,
  responseType,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  responseType?: 'json' | 'text' | 'arraybuffer';
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${castmagicApi.BASE_URL}${path}`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(responseType === undefined || responseType === 'json' ? {} : { Accept: '*/*' }),
      },
      queryParams: Object.entries(query ?? {}).reduce<Record<string, string>>(
        (params, [key, value]) => (value === undefined ? params : { ...params, [key]: value }),
        {}
      ),
      body,
      responseType,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new CastmagicApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
}

async function putBytes({ url, contentType, data }: { url: string; contentType: string; data: Buffer }): Promise<void> {
  try {
    await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url,
      headers: { 'Content-Type': contentType },
      body: data,
      redactBodyInErrors: true,
      timeout: UPLOAD_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new CastmagicApiError({
      message: `The file could not be sent to Castmagic's storage (HTTP ${error.response.status}). The upload link is valid for 30 minutes; run the step again.`,
      status: error.response.status,
    });
  }
}

async function waitUntil<T>({
  read,
  isDone,
}: {
  read: () => Promise<T>;
  isDone: (value: T) => boolean;
}): Promise<{ value: T; timedOut: boolean }> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const value = await read();
    if (isDone(value)) {
      return { value, timedOut: false };
    }
    if (Date.now() + POLL_INTERVAL_MS > deadline) {
      return { value, timedOut: true };
    }
  }
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  const details = parsed(body);
  const reason = reasonOf(details);
  if (status === 401) {
    return 'Castmagic did not accept the API key. Create a key at app.castmagic.io/developer under Secrets and paste all of it; it starts with cast_sk_.';
  }
  if (status === 403) {
    const required = text(details['required_tier']);
    const current = text(details['current_tier']);
    if (required !== undefined) {
      const plan = TIER_PLANS[required];
      return [
        `Castmagic refused this: it needs the "${required}" API tier${plan === undefined ? '' : `, which comes with the ${plan} plan and up`}.`,
        current === undefined ? undefined : `Your plan gives the "${current}" tier.`,
        'Upgrade the Castmagic plan to use this step.',
        reason === undefined ? undefined : `Castmagic said: ${reason}`,
      ]
        .filter((part) => part !== undefined)
        .join(' ');
    }
    if (reason !== undefined && /does not include api access/i.test(reason)) {
      return 'Your Castmagic plan does not include API access. The API needs an active Starter plan or higher (the "core" tier). The API key itself is fine; upgrade the plan.';
    }
  }
  if (status === 402) {
    return reason === undefined
      ? 'Castmagic refused the request because of a plan limit, such as storage or transcription minutes. Check the usage of the plan in Castmagic, or upgrade it.'
      : `Castmagic refused the request because of a plan limit: ${reason}`;
  }
  if (status === 429) {
    return 'Castmagic rate limit reached (60, 300 or 1,000 requests a minute, by plan). Try again in a minute.';
  }
  if (reason !== undefined) {
    return `Castmagic refused the request: ${reason}`;
  }
  if (status === 404) {
    return 'Castmagic could not find that. Check the ID, and that the API key belongs to a member of its space.';
  }
  return `Castmagic answered with HTTP ${status}.`;
}

function parsed(body: unknown): Record<string, unknown> {
  if (isRecord(body)) {
    return body;
  }
  if (typeof body !== 'string') {
    return {};
  }
  try {
    const value: unknown = JSON.parse(body);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

function reasonOf(details: Record<string, unknown>): string | undefined {
  const single = text(details['error']);
  if (single !== undefined) {
    return single;
  }
  const fields = isRecord(details['errors']) ? details['errors'] : {};
  const listed = Object.entries(fields).flatMap(([field, value]) => {
    const reasons = Array.isArray(value) ? strings(value) : strings([value]);
    return reasons.length === 0 ? [] : [`${field} ${reasons.join(', ')}`];
  });
  return listed.length === 0 ? undefined : listed.join('; ');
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

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => text(item) ?? []);
}

const REQUEST_TIMEOUT_MS = 30000;
const UPLOAD_TIMEOUT_MS = 600000;
const POLL_INTERVAL_MS = 5000;
const WAIT_LIMIT_MS = 240000;
const TIER_PLANS: Record<string, string | undefined> = { core: 'Starter', automation: 'Team', platform: 'Business' };

export class CastmagicApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'CastmagicApiError';
    this.status = status;
  }
}
