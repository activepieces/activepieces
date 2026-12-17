import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

const CHARGEBEE_API_SUFFIX = '/api/v2';
const SITE_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;

function normalizeChargebeeSite(site: string): string {
  const normalized = String(site ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.chargebee\.com$/, '');
  if (!SITE_PATTERN.test(normalized)) {
    throw new Error(
      'Chargebee site is invalid. Enter only the site name, for example "acme" or "acme-test" for acme.chargebee.com.'
    );
  }
  return normalized;
}

function getChargebeeBaseUrl(site: string): string {
  return `https://${normalizeChargebeeSite(site)}.chargebee.com${CHARGEBEE_API_SUFFIX}`;
}

function getChargebeeAuthHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${String(apiKey ?? '').trim()}:`).toString('base64')}`;
}

function cleanObject(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => {
      if (entry === undefined || entry === null) {
        return false;
      }
      if (typeof entry === 'string') {
        return entry.trim().length > 0;
      }
      return true;
    })
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFormEncoded(body: Record<string, unknown>): string {
  return Object.entries(body)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
}

function buildPath({
  path,
  query,
}: {
  path: string;
  query?: Record<string, unknown>;
}): string {
  if (!query) {
    return path;
  }
  const encoded = toFormEncoded(cleanObject(query));
  if (encoded.length === 0) {
    return path;
  }
  return `${path}${path.includes('?') ? '&' : '?'}${encoded}`;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function toChargebeeError({
  error,
  operation,
  method,
}: {
  error: unknown;
  operation: string;
  method: HttpMethod;
}): ChargebeeApiError {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const body = isRecord(error.response.body) ? error.response.body : {};
    const apiErrorCode =
      readString(body['api_error_code']) ?? readString(body['error_code']);
    const vendorMessage =
      readString(body['message']) ??
      textBodyMessage(error.response.body) ??
      'no error message returned';
    const codePart = apiErrorCode ? `, api_error_code ${apiErrorCode}` : '';
    return new ChargebeeApiError({
      message: `Chargebee ${operation} failed (status ${status}${codePart}): ${vendorMessage}`,
      httpStatus: status,
      apiErrorCode,
    });
  }
  const reason = error instanceof Error ? error.message : 'unknown error';
  const mayHaveApplied =
    method === HttpMethod.GET
      ? ''
      : ' The request may still have been applied in Chargebee; check before retrying.';
  return new ChargebeeApiError({
    message: `Chargebee ${operation} failed: network error or timeout (${reason}).${mayHaveApplied}`,
    httpStatus: undefined,
    apiErrorCode: undefined,
  });
}

function textBodyMessage(body: unknown): string | undefined {
  if (typeof body !== 'string') {
    return undefined;
  }
  const text = body
    .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?[a-zA-Z!][^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length === 0) {
    return undefined;
  }
  const chars = Array.from(text);
  return chars.length > 300 ? `${chars.slice(0, 300).join('')}…` : text;
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

async function chargebeeRequest<TResponse>({
  site,
  apiKey,
  method,
  path,
  query,
  body,
  operation,
  contentType = 'application/x-www-form-urlencoded',
}: ChargebeeRequestParams): Promise<TResponse> {
  const url = `${getChargebeeBaseUrl(site)}${buildPath({ path, query })}`;
  const isFormEncoded = contentType === 'application/x-www-form-urlencoded';
  const serializedBody = body && isFormEncoded ? toFormEncoded(body) : body;
  try {
    const response = await httpClient.sendRequest<TResponse>({
      method,
      url,
      headers: {
        Accept: 'application/json',
        Authorization: getChargebeeAuthHeader(apiKey),
        'Content-Type': contentType,
      },
      body: serializedBody,
      redactBodyInErrors: true,
    });
    return response.body;
  } catch (error) {
    throw toChargebeeError({
      error,
      operation: operation ?? `${method} ${path.split('?')[0]}`,
      method,
    });
  }
}

function requireId({ value, label }: { value: unknown; label: string }): string {
  const id =
    typeof value === 'string' || typeof value === 'number'
      ? String(value).trim()
      : '';
  if (id.length === 0) {
    throw new Error(`${label} is required.`);
  }
  return id;
}

function encodeId({ value, label }: { value: unknown; label: string }): string {
  return encodeURIComponent(requireId({ value, label }));
}

function resolveLimit(value: unknown): number {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return 25;
  }
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('Limit must be a whole number between 1 and 100.');
  }
  return limit;
}

function optionalTrimmed(value: unknown): string | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseListResponse<TItem>({
  body,
  operation,
  mapEntry,
}: {
  body: unknown;
  operation: string;
  mapEntry: (entry: Record<string, unknown>) => TItem | undefined;
}): ChargebeeListResult<TItem> {
  if (!isRecord(body) || !Array.isArray(body['list'])) {
    throw new Error(
      `Chargebee ${operation} returned an unexpected response (no "list" array).`
    );
  }
  const items = body['list'].map((entry) => {
    const mapped = isRecord(entry) ? mapEntry(entry) : undefined;
    if (mapped === undefined) {
      throw new Error(
        `Chargebee ${operation} returned an unexpected list entry shape.`
      );
    }
    return mapped;
  });
  return { items, next_offset: readNextOffset(body['next_offset']) };
}

function readNextOffset(value: unknown): string | null {
  if (Array.isArray(value) && value.length > 0) {
    return JSON.stringify(value.map((part) => String(part)));
  }
  if (typeof value === 'number') {
    return String(value);
  }
  return readString(value) ?? null;
}

function pickRecord({
  entry,
  key,
}: {
  entry: Record<string, unknown>;
  key: string;
}): Record<string, unknown> | undefined {
  const value = entry[key];
  return isRecord(value) ? value : undefined;
}

class ChargebeeApiError extends Error {
  readonly httpStatus: number | undefined;
  readonly apiErrorCode: string | undefined;

  constructor({
    message,
    httpStatus,
    apiErrorCode,
  }: {
    message: string;
    httpStatus: number | undefined;
    apiErrorCode: string | undefined;
  }) {
    super(message);
    this.name = 'ChargebeeApiError';
    this.httpStatus = httpStatus;
    this.apiErrorCode = apiErrorCode;
  }
}

type ChargebeeRequestParams = {
  site: string;
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  operation?: string;
  contentType?: 'application/json' | 'application/x-www-form-urlencoded';
};

type ChargebeeListResult<TItem> = {
  items: TItem[];
  next_offset: string | null;
};

export {
  ChargebeeApiError,
  chargebeeRequest,
  cleanObject,
  encodeId,
  getChargebeeAuthHeader,
  getChargebeeBaseUrl,
  isRecord,
  normalizeChargebeeSite,
  optionalTrimmed,
  parseListResponse,
  pickRecord,
  requireId,
  resolveLimit,
};
export type { ChargebeeListResult, ChargebeeRequestParams };
