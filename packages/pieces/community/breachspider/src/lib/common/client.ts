import {
  HttpError,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';

export const BASE_URL = 'https://breachspider.com/api';

export class BreachSpiderApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor({
    operation,
    status,
    body,
  }: {
    operation: string;
    status: number;
    body: unknown;
  }) {
    const error =
      isRecord(body) && isRecord(body['error']) ? body['error'] : undefined;
    const code =
      error && typeof error['code'] === 'string' ? error['code'] : undefined;
    const message =
      error && typeof error['message'] === 'string'
        ? error['message']
        : describeBody(body);
    super(
      `BreachSpider ${operation} failed (${status}${
        code ? ` ${code}` : ''
      }): ${message}`
    );
    this.name = 'BreachSpiderApiError';
    this.status = status;
    this.code = code;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function apiKeyOf(auth: unknown): string {
  const raw =
    typeof auth === 'string'
      ? auth
      : isRecord(auth)
      ? auth['secret_text']
      : undefined;
  return String(raw ?? '').trim();
}

export function authHeaders(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey.trim()}` };
}

/** Sends one request to the BreachSpider API and returns the `data` member of the response envelope. */
export async function breachspiderRequest<T>({
  apiKey,
  method,
  path,
  body,
  operation,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  operation: string;
}): Promise<T> {
  const request: HttpRequest = {
    method,
    url: `${BASE_URL}${path}`,
    headers: { ...authHeaders(apiKey), Accept: 'application/json' },
    body,
  };
  try {
    const response = await httpClient.sendRequest<{ data: T }>(request);
    return response.body.data;
  } catch (error) {
    if (error instanceof HttpError) {
      const { response } = error.errorMessage() as {
        response: { status: number; body: unknown };
      };
      throw new BreachSpiderApiError({
        operation,
        status: response.status,
        body: response.body,
      });
    }
    throw error;
  }
}

export function requireText({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): string {
  const text =
    value === undefined || value === null ? '' : String(value).trim();
  if (text === '') {
    throw new Error(`${label} is required.`);
  }
  return text;
}

export function optionalText(value: unknown): string | undefined {
  const text =
    value === undefined || value === null ? '' : String(value).trim();
  return text === '' ? undefined : text;
}

function describeBody(body: unknown): string {
  if (typeof body === 'string' && body.trim() !== '') {
    return body.slice(0, 300);
  }
  return body === undefined
    ? 'no details returned'
    : JSON.stringify(body).slice(0, 300);
}
