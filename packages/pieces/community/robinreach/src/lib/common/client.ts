import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const robinreachApi = {
  BASE_URL: 'https://robinreach.com/api/v1',
  call,
  upload,
  isRecord,
  records,
  text,
  strings,
  profileId,
};

async function call({
  apiKey,
  method,
  path,
  brandId,
  query,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  brandId?: string;
  query?: Record<string, string>;
  body?: Record<string, unknown> | FormData;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${robinreachApi.BASE_URL}${path}`,
      headers: { Authorization: `Bearer ${apiKey}` },
      queryParams: { ...query, ...(brandId === undefined ? {} : { brand_id: brandId }) },
      body,
      timeout: body instanceof FormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new RobinreachApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
}

async function upload({
  apiKey,
  brandId,
  file,
  fields,
}: {
  apiKey: string;
  brandId?: string;
  file: { filename: string; data: Buffer };
  fields: Record<string, string | undefined>;
}): Promise<unknown> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.data)]), file.filename);
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      form.append(key, value);
    }
  }
  return call({ apiKey, method: HttpMethod.POST, path: '/attachments', brandId, body: form });
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  const details = isRecord(body) ? body : {};
  if (status === 401) {
    return 'RobinReach did not accept the API key. Create a key under Integrations in RobinReach; API keys need the Bloom, Thrive or Scale plan.';
  }
  if (status === 429) {
    const wait = details['retry_after_seconds'];
    return `RobinReach rate limit reached.${typeof wait === 'number' ? ` Try again in ${wait} seconds.` : ' Try again in a minute.'}`;
  }
  const listed = [...strings(details['errors']), ...records(details['failed']).flatMap((item) => strings(item['errors']))];
  const reasons = listed.length > 0 ? listed : [...strings([details['error']]), ...strings([details['message']])].slice(0, 1);
  if (reasons.length > 0) {
    return `RobinReach refused the request: ${reasons.join(' ')}`;
  }
  if (status === 404) {
    return 'RobinReach could not find that. Check the ID, and that it belongs to the chosen brand.';
  }
  return `RobinReach answered with HTTP ${status}.`;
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

function profileId(value: string): string | number {
  return /^\d+$/.test(value) ? Number(value) : value;
}

const REQUEST_TIMEOUT_MS = 30000;
const UPLOAD_TIMEOUT_MS = 120000;

export class RobinreachApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'RobinreachApiError';
    this.status = status;
  }
}
