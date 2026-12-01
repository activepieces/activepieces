import { HttpMethod, httpClient, QueryParams } from '@activepieces/pieces-common';

const BASE_URL = 'https://app.argorant.com/api/v1';

async function argorantRequest<T>({
  apiKey,
  method,
  path,
  body,
  query = {},
  idempotencyKey,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  idempotencyKey?: string;
}): Promise<T> {
  const queryParams: QueryParams = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      queryParams[key] = String(value);
    }
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${BASE_URL}${path}`,
      headers,
      queryParams,
      body,
    });
    return response.body;
  } catch (error: unknown) {
    throw toArgorantError({ error, method, path });
  }
}

function readFailure(error: unknown): { status: number | undefined; body: unknown } {
  if (typeof error !== 'object' || error === null) {
    return { status: undefined, body: undefined };
  }
  const response: unknown = Reflect.get(error, 'response');
  if (typeof response !== 'object' || response === null) {
    return { status: undefined, body: undefined };
  }
  const status: unknown = Reflect.get(response, 'status');
  return {
    status: typeof status === 'number' ? status : undefined,
    body: Reflect.get(response, 'body'),
  };
}

function apiMessage(body: unknown): string | undefined {
  if (typeof body === 'string' && body.trim() !== '') {
    return body.slice(0, 300);
  }
  if (typeof body === 'object' && body !== null) {
    for (const key of ['message', 'error', 'detail']) {
      const value: unknown = Reflect.get(body, key);
      if (typeof value === 'string' && value.trim() !== '') {
        return value.slice(0, 300);
      }
      if (typeof value === 'object' && value !== null) {
        const nested: unknown = Reflect.get(value, 'message');
        if (typeof nested === 'string' && nested.trim() !== '') {
          return nested.slice(0, 300);
        }
      }
    }
  }
  return undefined;
}

function toArgorantError({
  error,
  method,
  path,
}: {
  error: unknown;
  method: HttpMethod;
  path: string;
}): ArgorantApiError {
  const { status, body } = readFailure(error);
  const detail = apiMessage(body);
  let message: string;
  if (status === 401 || status === 403) {
    message = 'Argorant rejected the API key. Check the connection.';
  } else if (status === 402) {
    message = 'Your Argorant plan or credits do not cover this request.';
  } else if (status === 404) {
    message = `Argorant could not find the requested resource (${method} ${path}).`;
  } else if (status === 429) {
    message = 'Argorant rate limit reached. Try again shortly.';
  } else if (status === undefined) {
    message = `Argorant request failed (${method} ${path}): network error.`;
  } else {
    message = `Argorant request failed with status ${status} (${method} ${path}).`;
  }
  return new ArgorantApiError({
    message: detail ? `${message} ${detail}` : message,
    statusCode: status,
    responseBody: body,
  });
}

class ArgorantApiError extends Error {
  readonly statusCode: number | undefined;
  readonly responseBody: unknown;
  constructor({
    message,
    statusCode,
    responseBody,
  }: {
    message: string;
    statusCode: number | undefined;
    responseBody: unknown;
  }) {
    super(message);
    this.name = 'ArgorantApiError';
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

function splitList(value: string | undefined | null): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export { BASE_URL, argorantRequest, ArgorantApiError, splitList };
