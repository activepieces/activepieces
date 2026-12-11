import { httpClient, HttpError, HttpHeaders, HttpMethod, HttpResponse, QueryParams } from '@activepieces/pieces-common';

const TIMEOUT_MS = 180_000;
const PORTAL_URL = 'https://portal.usestring.ai';

async function request<T>({
  apiKey,
  method,
  path,
  body,
  queryParams,
  operation,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: QueryParams;
  operation: string;
}): Promise<HttpResponse<T>> {
  try {
    return await httpClient.sendRequest<T>({
      method,
      url: `${STRING_API_BASE_URL}${path}`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body,
      queryParams,
      timeout: TIMEOUT_MS,
      redactBodyInErrors: true,
    });
  } catch (error) {
    throw toError({ error, operation });
  }
}

function readHeader({ headers, name }: { headers: HttpHeaders | undefined; name: string }): string | null {
  const value = headers?.[name];
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString({ record, key }: { record: Record<string, unknown>; key: string }): string | null {
  const value = record[key];
  return typeof value === 'string' ? value : null;
}

function readNumber({ record, key }: { record: Record<string, unknown>; key: string }): number | null {
  const value = record[key];
  return typeof value === 'number' ? value : null;
}

function assertApiUrl({ urlProp }: { urlProp: unknown }): void {
  const value = isRecord(urlProp) ? urlProp['url'] : urlProp;
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) {
    return;
  }
  const origin = new URL(value).origin;
  if (origin !== new URL(STRING_API_BASE_URL).origin) {
    throw new Error(`Custom API Call only sends requests to ${STRING_API_BASE_URL}. Use a path such as /fetch, or a full URL on that host.`);
  }
}

function toError({ error, operation }: { error: unknown; operation: string }): StringWebAccessError {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const detail = describeBody({ body: error.response.body });
    return new StringWebAccessError({
      message: `String Web Access ${operation} failed (HTTP ${status})${detail ? `: ${asSentence({ text: detail })}` : '.'}${hintForStatus({ status })}`,
      status,
    });
  }
  const reason = error instanceof Error ? error.message : String(error);
  return new StringWebAccessError({
    message: `String Web Access ${operation} could not reach the API: ${reason}`,
    status: null,
  });
}

function describeBody({ body }: { body: unknown }): string | null {
  if (!isRecord(body)) {
    return typeof body === 'string' && body.trim() !== '' ? body.trim().slice(0, 500) : null;
  }
  return readString({ record: body, key: 'message' }) ?? readString({ record: body, key: 'error' });
}

function asSentence({ text }: { text: string }): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function hintForStatus({ status }: { status: number }): string {
  if (status === 401) {
    return ` Reconnect with an active API key from ${PORTAL_URL}/api-keys.`;
  }
  if (status === 402) {
    return ` Add funds at ${PORTAL_URL}/usage, then retry.`;
  }
  if (status === 429) {
    return ' Wait a moment, then retry.';
  }
  return '';
}

export const STRING_API_BASE_URL = 'https://request.usestring.ai/v1';

export const stringWebAccessClient = { request, readHeader, isRecord, readString, readNumber, assertApiUrl };

export class StringWebAccessError extends Error {
  readonly status: number | null;

  constructor({ message, status }: { message: string; status: number | null }) {
    super(message);
    this.name = 'StringWebAccessError';
    this.status = status;
  }
}
