import {
  httpClient,
  HttpError,
  HttpMethod,
  HttpRequest,
  QueryParams,
} from '@activepieces/pieces-common';

export const BILLIONVERIFY_API_URL = 'https://api.billionverify.com';

const MAX_RATE_LIMIT_RETRIES = 3;

export class BillionVerifyApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'BillionVerifyApiError';
  }
}

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') {
    return body;
  }
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function errorMessage(status: number, rawBody: unknown): string {
  const body = parseBody(rawBody);
  const response = (typeof body === 'object' && body !== null ? body : {}) as {
    message?: string;
    error?: { message?: string };
  };
  const detail =
    response.error?.message ??
    response.message ??
    (typeof body === 'string' && body.length > 0 ? body : undefined);
  return `BillionVerify returned HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

async function sendRaw<T>(
  request: Omit<HttpRequest, 'url' | 'headers'> & {
    apiKey: string;
    path: string;
  }
): Promise<T> {
  const { apiKey, path, ...rest } = request;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await httpClient.sendRequest<T>({
        ...rest,
        url: `${BILLIONVERIFY_API_URL}${path}`,
        headers: { 'BV-API-KEY': apiKey },
      });
      return response.body;
    } catch (e) {
      if (!(e instanceof HttpError)) {
        throw e;
      }
      const { status, body } = e.response;
      if (status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
        continue;
      }
      throw new BillionVerifyApiError(status, errorMessage(status, body));
    }
  }
}

// Every JSON response is wrapped as { success, code, message, data }.
async function send<T>({
  apiKey,
  method,
  path,
  queryParams,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  queryParams?: QueryParams;
  body?: unknown;
}): Promise<T> {
  const response = await sendRaw<{ data: T }>({
    apiKey,
    method,
    path,
    queryParams,
    body,
  });
  return response.data;
}

async function downloadFilteredResults({
  apiKey,
  jobId,
  statuses,
}: {
  apiKey: string;
  jobId: string;
  statuses: string[];
}): Promise<Buffer> {
  return sendRaw<Buffer>({
    apiKey,
    method: HttpMethod.GET,
    path: `/v1/verify/file/${encodeURIComponent(jobId)}/results`,
    queryParams: Object.fromEntries(statuses.map((status) => [status, 'true'])),
    responseType: 'arraybuffer',
  });
}

async function createWebhook({
  apiKey,
  url,
  event,
}: {
  apiKey: string;
  url: string;
  event: WebhookEvent;
}): Promise<{ id: string; secret: string }> {
  return send<{ id: string; secret: string }>({
    apiKey,
    method: HttpMethod.POST,
    path: '/v1/webhooks',
    body: { url, events: [event] },
  });
}

async function deleteWebhook({
  apiKey,
  id,
}: {
  apiKey: string;
  id: string;
}): Promise<void> {
  try {
    await send({
      apiKey,
      method: HttpMethod.DELETE,
      path: `/v1/webhooks/${encodeURIComponent(id)}`,
    });
  } catch (e) {
    // Already gone, e.g. deleted in the BillionVerify dashboard.
    if (e instanceof BillionVerifyApiError && e.status === 404) {
      return;
    }
    throw e;
  }
}

export const billionverifyApi = {
  send,
  downloadFilteredResults,
  createWebhook,
  deleteWebhook,
};

export type WebhookEvent = 'file.completed' | 'domain_search.completed';

export type CreditBalance = {
  account_id: string;
  api_key_id: string;
  api_key_name: string;
  credits_balance: number;
  credits_consumed: number;
  credits_added: number;
  last_updated: string;
};

export type FileJob = {
  task_id: string;
  file_name?: string;
  status: string;
  total_emails?: number;
  processed_emails?: number;
  valid_emails?: number;
  invalid_emails?: number;
  role_emails?: number;
  catchall_emails?: number;
  unknown_emails?: number;
  risky_emails?: number;
  disposable_emails?: number;
  credits_used?: number;
  download_url?: string;
  direct_download_url?: string;
  direct_download_expires_at?: string | null;
  result_download_available?: boolean;
  result_download_unavailable_reason?: string;
  started_at?: string;
  completed_at?: string;
  [key: string]: unknown;
};

export type FileJobList = {
  items?: FileJob[];
  has_more?: boolean;
  next_cursor?: string;
};
