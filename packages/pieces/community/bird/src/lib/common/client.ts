import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import type { BirdAuthValue, BirdQuery } from './types';

function regionFor({ token }: { token: string }): string {
  const match = /^b[kt]_([a-z]{2}[0-9]+)_([A-Za-z0-9_-]+)$/.exec(token);
  if (!match) {
    throw new Error(
      'This Bird connection is not valid. Reconnect Bird, or create a new API key in Bird under Platform tools > API keys.'
    );
  }
  return match[1];
}

function accessToken({ auth }: { auth: BirdAuthValue }): string {
  if (auth.type !== AppConnectionType.SECRET_TEXT) {
    regionFor({ token: auth.access_token });
    return auth.access_token;
  }
  if (!/^bk_(eu1|us1)_/.test(auth.secret_text)) {
    throw new Error(
      'This is not a Bird API key. Keys start with bk_eu1_ or bk_us1_; create one in Bird under Platform tools > API keys.'
    );
  }
  regionFor({ token: auth.secret_text });
  return auth.secret_text;
}

function region({ auth }: { auth: BirdAuthValue }): string {
  return regionFor({ token: accessToken({ auth }) });
}

function baseUrl({ auth }: { auth: BirdAuthValue }): string {
  return `https://${region({ auth })}.platform.bird.com`;
}

async function request<T>({
  auth,
  method,
  path,
  query = {},
  body,
  headers = {},
}: RequestParams & { auth: BirdAuthValue }): Promise<T> {
  const token = accessToken({ auth });
  if (path.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw new Error('The Bird action contains an invalid API path.');
  }
  const url = new URL(`${baseUrl({ auth })}${path}`);
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) {
        url.searchParams.append(key, item);
      }
    }
  }
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: url.toString(),
      headers: {
        ...headers,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body,
      followRedirects: false,
      retries: 0,
      timeout: 30000,
    });
    return response.body;
  } catch (error) {
    throw birdError({ error, token });
  }
}

function birdError({
  error,
  token,
}: {
  error: unknown;
  token: string;
}): BirdRequestError {
  const response = error instanceof HttpError ? error.response : undefined;
  const detail = errorDetail({ body: response?.body });
  const message =
    redact({ value: detail.message, token }) ??
    'The Bird request failed. Try again later.';
  const remediation = redact({ value: detail.remediation, token });
  const param = redact({ value: detail.param, token });
  const details = redact({ value: detail.details, token });
  const result = new BirdRequestError(
    [message, details, param ? `Field: ${param}.` : undefined, remediation]
      .filter(Boolean)
      .join(' ')
  );
  result.name = 'BirdRequestError';
  if (response && Number.isInteger(response.status)) {
    result.status = response.status;
  }
  const code = redact({ value: detail.code, token });
  if (code) {
    result.code = code;
  }
  if (param) {
    result.param = param;
  }
  return result;
}

function errorDetail({ body }: { body: unknown }): BirdErrorDetail {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return {};
  }
  const error = body.error;
  if (typeof error !== 'object' || error === null) {
    return {};
  }
  return {
    message: 'message' in error ? textOrUndefined(error.message) : undefined,
    remediation:
      'remediation' in error ? textOrUndefined(error.remediation) : undefined,
    param: 'param' in error ? textOrUndefined(error.param) : undefined,
    code: 'code' in error ? textOrUndefined(error.code) : undefined,
    details:
      'details' in error && Array.isArray(error.details)
        ? detailMessages({ details: error.details })
        : undefined,
  };
}

function detailMessages({ details }: { details: unknown[] }): string | undefined {
  const lines = details.flatMap((item) => {
    if (typeof item !== 'object' || item === null) {
      return [];
    }
    const message = 'message' in item ? textOrUndefined(item.message) : undefined;
    if (!message) {
      return [];
    }
    const param = 'param' in item ? textOrUndefined(item.param) : undefined;
    return [param ? `${param}: ${message}.` : `${message}.`];
  });
  return lines.length ? lines.join(' ') : undefined;
}

function textOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function redact({
  value,
  token,
}: {
  value: string | undefined;
  token: string;
}): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value
    .replaceAll(token, '[redacted]')
    .replace(/\b(?:bt|bk|brt)_[a-z]{2}[0-9]+_[A-Za-z0-9_-]+/g, '[redacted]');
}

class BirdRequestError extends Error {
  status?: number;
  code?: string;
  param?: string;
}

export const birdClient = { accessToken, region, baseUrl, request };

type RequestParams = {
  method: HttpMethod;
  path: string;
  query?: BirdQuery;
  body?: unknown;
  headers?: Record<string, string>;
};

type BirdErrorDetail = {
  message?: string;
  remediation?: string;
  param?: string;
  code?: string;
  details?: string;
};
