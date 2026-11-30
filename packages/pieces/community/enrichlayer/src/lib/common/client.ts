import {
  HttpMethod,
  httpClient,
  AuthenticationType,
} from '@activepieces/pieces-common';
import { BASE_URL } from './constants';
import { isNil } from '@activepieces/pieces-framework';

const MAX_VENDOR_TEXT = 500;
const REQUEST_TIMEOUT_MS = 120_000;
const ENRICHED_PAGE_SIZE_MAX = 10;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function vendorText(body: unknown): string {
  if (isNil(body)) {
    return '';
  }
  if (typeof body === 'string') {
    return body.trim().slice(0, MAX_VENDOR_TEXT);
  }
  if (isRecord(body)) {
    for (const key of ['description', 'message', 'detail', 'error']) {
      const value = body[key];
      if (typeof value === 'string' && value.trim() !== '') {
        return value.trim().slice(0, MAX_VENDOR_TEXT);
      }
    }
  }
  return JSON.stringify(body).slice(0, MAX_VENDOR_TEXT);
}

function statusHint(status: number): string {
  switch (status) {
    case 400:
      return 'the request parameters were rejected; check the step inputs';
    case 401:
      return 'the API key is invalid; check the connection';
    case 403:
      return 'the account is out of credits or the API key is disabled; check credits and the key in the Enrich Layer dashboard';
    case 404:
      return 'no matching record was found (not charged)';
    case 410:
      return 'this endpoint is no longer available';
    case 429:
      return 'rate limit reached; wait a minute and retry';
    case 503:
      return 'Enrich Layer could not complete the enrichment right now; retry later (not charged)';
    default:
      return status >= 500
        ? 'Enrich Layer had a server error; retry later'
        : 'the request failed';
  }
}

function readHttpFailure(
  error: unknown,
): { status: number; body: unknown } | null {
  if (!isRecord(error)) {
    return null;
  }
  const response = error['response'];
  if (!isRecord(response) || typeof response['status'] !== 'number') {
    return null;
  }
  return { status: response['status'], body: response['body'] };
}

function toEnrichlayerError({
  error,
  path,
}: {
  error: unknown;
  path: string;
}): EnrichlayerApiError {
  const failure = readHttpFailure(error);
  if (failure) {
    const detail = vendorText(failure.body);
    const message = `Enrich Layer request to ${path} failed with status ${failure.status}: ${statusHint(failure.status)}${detail === '' ? '' : ` (${detail})`}`;
    return new EnrichlayerApiError({
      message,
      httpStatus: failure.status,
      responseBody: failure.body,
    });
  }
  const reason =
    error instanceof Error
      ? error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'the request timed out'
        : `${error.message.slice(0, 200)}${causeText(error.cause)}`
      : String(error).slice(0, 200);
  return new EnrichlayerApiError({
    message: `Enrich Layer request to ${path} could not be completed: ${reason}`,
    httpStatus: undefined,
    responseBody: undefined,
  });
}

function causeText(cause: unknown): string {
  if (!isRecord(cause) && !(cause instanceof Error)) {
    return '';
  }
  const code = Reflect.get(cause, 'code');
  const message = Reflect.get(cause, 'message');
  const parts = [code, message].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  );
  return parts.length === 0 ? '' : ` (${parts.join(' ').slice(0, 200)})`;
}

function filterQueryParams(
  queryParams: Record<string, string | undefined>,
): Record<string, string> {
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(queryParams)) {
    if (!isNil(value) && value.trim() !== '') {
      filtered[key] = value.trim();
    }
  }
  return filtered;
}

export async function enrichlayerApiCall({
  apiKey,
  path,
  queryParams,
}: {
  apiKey: string;
  path: string;
  queryParams: Record<string, string | undefined>;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest<unknown>({
      method: HttpMethod.GET,
      url: `${BASE_URL}${path}`,
      headers: { Accept: 'application/json' },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: apiKey.trim(),
      },
      queryParams: filterQueryParams(queryParams),
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    throw toEnrichlayerError({ error, path });
  }
}

export function requireExactlyOne({
  values,
  message,
}: {
  values: Array<string | undefined>;
  message: string;
}): void {
  const provided = values.filter((value) => !isNil(value) && value.trim() !== '');
  if (provided.length !== 1) {
    throw new Error(message);
  }
}

export function requireAtLeastOne({
  values,
  message,
}: {
  values: Array<string | undefined>;
  message: string;
}): void {
  const provided = values.filter((value) => !isNil(value) && value.trim() !== '');
  if (provided.length === 0) {
    throw new Error(message);
  }
}

export function parsePageSize({
  value,
  min,
  max,
  enrichProfiles,
}: {
  value: string | undefined;
  min: number;
  max: number;
  enrichProfiles?: string;
}): string | undefined {
  if (isNil(value) || value.trim() === '') {
    return undefined;
  }
  const text = value.trim();
  const size = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(size) || size < min || size > max) {
    throw new Error(
      `Page Size must be a whole number from ${min} to ${max} (got "${text.slice(0, 50)}").`,
    );
  }
  if (enrichProfiles === 'enrich' && size > ENRICHED_PAGE_SIZE_MAX) {
    throw new Error(
      `Page Size must be ${ENRICHED_PAGE_SIZE_MAX} or less when Enrich Profiles is set to Enrich (got ${size}).`,
    );
  }
  return String(size);
}

export class EnrichlayerApiError extends Error {
  readonly httpStatus: number | undefined;
  readonly responseBody: unknown;

  constructor({
    message,
    httpStatus,
    responseBody,
  }: {
    message: string;
    httpStatus: number | undefined;
    responseBody: unknown;
  }) {
    super(message);
    this.name = 'EnrichlayerApiError';
    this.httpStatus = httpStatus;
    this.responseBody = responseBody;
  }
}
