import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

let verifiedTlsAgent: Promise<unknown> | undefined;

async function bokioRequest<T>({
  auth,
  method,
  path,
  body,
  queryParams,
  operation,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: BokioRequestParams): Promise<T> {
  const companyId = auth.companyId.trim();
  const authorization = bearerToken(auth.api_key);
  if (companyId.length === 0) {
    throw new Error('Bokio connection is missing the Company ID.');
  }
  const cleanQuery: Record<string, string> = {};
  for (const [key, value] of Object.entries(queryParams ?? {})) {
    if (value !== undefined && value !== '') {
      cleanQuery[key] = value;
    }
  }
  try {
    const dispatcher = await verifiedTlsDispatcher();
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${BASE_URL}/companies/${encodeURIComponent(companyId)}${path}`,
      headers: {
        Authorization: authorization,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      queryParams: cleanQuery,
      body,
      timeout: timeoutMs,
      redactBodyInErrors: true,
    }, { dispatcher });
    return response.body;
  } catch (error) {
    throw toBokioError({ error, operation, method, timeoutMs });
  }
}

function toBokioError({
  error,
  operation,
  method,
  timeoutMs,
}: {
  error: unknown;
  operation: string;
  method: HttpMethod;
  timeoutMs: number;
}): BokioError {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const apiError = extractApiError(error.response.body);
    const fieldParts = apiError.errors.map((fieldError) =>
      fieldError.field ? `${fieldError.field}: ${fieldError.message}` : fieldError.message
    );
    const repeated = apiError.errors.some((fieldError) => withoutFullStop(fieldError.message) === withoutFullStop(apiError.message ?? ''));
    const parts = [
      ...(apiError.message && !repeated ? [apiError.message] : []),
      ...fieldParts,
      ...(apiError.innerCode ? [`reason: ${apiError.innerCode}`] : []),
      ...(status >= 500 && apiError.supportId ? [`Bokio error ID: ${apiError.supportId}`] : []),
    ];
    const detail = asSentence(parts.length > 0 ? parts.map(withoutFullStop).join('; ') : describeStatus(status));
    return new BokioError({
      message: `Bokio ${operation} failed (HTTP ${status}${
        apiError.code ? `, ${apiError.code}` : ''
      }): ${detail}${status >= 500 ? unknownOutcomeHint(method) : ''}`,
      status,
      responseBody: error.response.body,
    });
  }
  return new BokioError({
    message: `Bokio ${operation} did not complete (network error: ${describeNetworkError({ error, timeoutMs })}).${
      wasNeverSent(error) ? '' : unknownOutcomeHint(method)
    }`,
    status: 0,
    responseBody: null,
  });
}

function withoutFullStop(text: string): string {
  return text.trim().replace(/([^.])\.$/, '$1');
}

function asSentence(text: string): string {
  return /([.!?]|https?:\/\/\S+)$/.test(text) ? text : `${text}.`;
}

function verifiedTlsDispatcher(): Promise<unknown> {
  verifiedTlsAgent ??= import('undici').then(({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }));
  return verifiedTlsAgent;
}

function unknownOutcomeHint(method: HttpMethod): string {
  return method === HttpMethod.GET
    ? ''
    : ' The request may still have been applied in Bokio; check before retrying.';
}

function describeNetworkError({ error, timeoutMs }: { error: unknown; timeoutMs: number }): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  if (error.name === 'AbortError') {
    return `no answer within ${Math.round(timeoutMs / 1000)} seconds`;
  }
  const cause = error.cause;
  if (!(cause instanceof Error)) {
    return error.message;
  }
  const code = causeCode(error);
  const detail = code && !cause.message.includes(code) ? `${code} ${cause.message}`.trim() : cause.message;
  return detail.length > 0 ? `${error.message}: ${detail}` : error.message;
}

function causeCode(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined;
}

function wasNeverSent(error: unknown): boolean {
  return /^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|UND_ERR_CONNECT_TIMEOUT)$|CERT|SIGNATURE/.test(causeCode(error) ?? '');
}

function unwrapApiError(body: unknown): unknown {
  if (!isRecord(body)) {
    return body;
  }
  if (isRecord(body['apiError'])) {
    return body['apiError'];
  }
  return isRecord(body['error']) ? body['error'] : body;
}

function plainText(body: unknown): string | undefined {
  if (typeof body !== 'string') {
    return undefined;
  }
  const text = body.trim();
  return text.length > 0 && !text.startsWith('<') ? text : undefined;
}

function extractApiError(body: unknown): ParsedApiError {
  const source = unwrapApiError(body);
  if (!isRecord(source)) {
    return {
      code: undefined,
      innerCode: undefined,
      supportId: undefined,
      message: plainText(body),
      errors: [],
    };
  }
  const errors: { field: string | undefined; message: string }[] = [];
  const rawErrors = source['errors'];
  if (Array.isArray(rawErrors)) {
    for (const entry of rawErrors) {
      if (isRecord(entry) && typeof entry['message'] === 'string') {
        errors.push({
          field: typeof entry['field'] === 'string' ? entry['field'] : undefined,
          message: entry['message'],
        });
      }
    }
  }
  return {
    code: typeof source['code'] === 'string' ? source['code'] : undefined,
    innerCode: typeof source['innerCode'] === 'string' ? source['innerCode'] : undefined,
    supportId: typeof source['bokioErrorId'] === 'string' ? source['bokioErrorId'] : undefined,
    message:
      typeof source['message'] === 'string'
        ? source['message']
        : typeof source['error'] === 'string'
        ? source['error']
        : undefined,
    errors,
  };
}

function describeStatus(status: number): string {
  if (status === 401) {
    return 'the API key is invalid or expired.';
  }
  if (status === 403) {
    return 'access denied or quota exceeded.';
  }
  if (status === 404) {
    return 'not found.';
  }
  if (status === 429) {
    return 'rate limit exceeded; try again later.';
  }
  return 'unexpected response.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampPageSize(pageSize: unknown): string | undefined {
  const parsed = toOptionalNumber(pageSize);
  if (parsed === undefined) {
    return undefined;
  }
  return String(Math.min(100, Math.max(1, Math.floor(parsed))));
}

function clampPage(page: unknown): string | undefined {
  const parsed = toOptionalNumber(page);
  if (parsed === undefined) {
    return undefined;
  }
  return String(Math.max(1, Math.floor(parsed)));
}

function listParams({
  page,
  pageSize,
  query,
}: {
  page: unknown;
  pageSize: unknown;
  query?: string;
}): Record<string, string> {
  const params: Record<string, string> = {};
  const pageValue = clampPage(page);
  const pageSizeValue = clampPageSize(pageSize);
  if (pageValue) {
    params['page'] = pageValue;
  }
  if (pageSizeValue) {
    params['pageSize'] = pageSizeValue;
  }
  if (query) {
    params['query'] = query;
  }
  return params;
}

function buildFilter(conditions: FilterCondition[]): string {
  const parts: string[] = [];
  for (const condition of conditions) {
    const value = condition.value?.trim();
    if (!value) {
      continue;
    }
    if (value.includes('&&') || value.includes('||')) {
      throw new Error(
        `Bokio filter value for "${condition.field}" cannot contain "&&" or "||".`
      );
    }
    parts.push(`${condition.field}${condition.operator}${value}`);
  }
  return parts.join('&&');
}

function normalizePage<T>(body: unknown): BokioPage<T> {
  if (Array.isArray(body)) {
    return { items: body, totalItems: body.length, totalPages: 1, currentPage: 1 };
  }
  if (!isRecord(body)) {
    return { items: [], totalItems: 0, totalPages: 0, currentPage: 1 };
  }
  const rawItems = Array.isArray(body['items'])
    ? body['items']
    : Array.isArray(body['result'])
    ? body['result']
    : [];
  return {
    items: rawItems,
    totalItems: toOptionalNumber(body['totalItems']) ?? rawItems.length,
    totalPages: toOptionalNumber(body['totalPages']) ?? 1,
    currentPage: toOptionalNumber(body['currentPage']) ?? 1,
  };
}

function toOptionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

class BokioError extends Error {
  readonly status: number;
  readonly responseBody: unknown;

  constructor({
    message,
    status,
    responseBody,
  }: {
    message: string;
    status: number;
    responseBody: unknown;
  }) {
    super(message);
    this.name = 'BokioError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

type ParsedApiError = {
  code: string | undefined;
  innerCode: string | undefined;
  supportId: string | undefined;
  message: string | undefined;
  errors: { field: string | undefined; message: string }[];
};

const REQUEST_TIMEOUT_MS = 45_000;

export const BASE_URL = 'https://api.bokio.se/v1';

export const bokioClient = {
  request: bokioRequest,
  listParams,
  buildFilter,
  normalizePage,
  toOptionalNumber,
  isRecord,
};

export function mayReceiveToken(url: unknown): boolean {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    return true;
  }
  if (!URL.canParse(url)) {
    return false;
  }
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && hostname === 'api.bokio.se';
}

export function bearerToken(apiKey: string): string {
  const token = apiKey.trim();
  if (!/^[\x21-\x7e]*$/.test(token)) {
    throw new Error('The Bokio API Key contains a space, a line break or another character a token cannot have. Copy it again.');
  }
  return `Bearer ${token}`;
}

export { BokioError };

export type BokioAuthProps = {
  companyId: string;
  api_key: string;
};

export type BokioRequestParams = {
  auth: BokioAuthProps;
  method: HttpMethod;
  path: string;
  operation: string;
  body?: unknown;
  queryParams?: Record<string, string | undefined>;
  timeoutMs?: number;
};

export type FilterCondition = {
  field: string;
  operator: '==' | '!=' | '>=' | '<=' | '>' | '<' | '~';
  value: string | undefined;
};

export type BokioPage<T> = {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
};
