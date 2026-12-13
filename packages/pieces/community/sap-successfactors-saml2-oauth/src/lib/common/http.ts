import {
  AuthenticationType,
  HttpMessageBody,
  HttpMethod,
  HttpResponse,
  QueryParams,
  httpClient,
} from '@activepieces/pieces-common';

function normalizeApiServerUrl(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';

  if (!trimmed) {
    throw new Error('API Server URL is required.');
  }

  if (SCHEMELESS_HOST_WITH_PORT.test(trimmed)) {
    throw new Error(
      'API Server URL is missing https://. Enter it as https://<host>, for example https://api4.successfactors.com.',
    );
  }

  const withScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  if (!URL.canParse(withScheme)) {
    throw new Error('API Server URL must be a valid URL, for example https://api4.successfactors.com.');
  }

  const parsed = new URL(withScheme);

  if (parsed.protocol !== 'https:') {
    throw new Error('API Server URL must use HTTPS.');
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(
      'API Server URL must not include credentials, query parameters or a fragment.',
    );
  }

  if (!ALLOWED_PATHS.has(parsed.pathname.replace(/\/+$/, ''))) {
    throw new Error(
      'API Server URL must be the server address only, for example https://api4.successfactors.com.',
    );
  }

  if (parsed.port) {
    throw new Error('API Server URL must not include a port.');
  }

  const hostname = parsed.hostname.toLowerCase();

  if (!isSuccessFactorsHost(hostname)) {
    throw new Error(
      `API Server URL must be an SAP SuccessFactors API server (a host under ${SUCCESSFACTORS_API_DOMAINS.join(', ')}). See SAP's "List of SAP SuccessFactors API Servers".`,
    );
  }

  return `https://${hostname}`;
}

function isSuccessFactorsHost(hostname: string): boolean {
  return SUCCESSFACTORS_API_DOMAINS.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
}

function requireNonEmpty({
  value,
  fieldName,
}: {
  value: string | undefined;
  fieldName: string;
}): string {
  const trimmed = value?.trim() ?? '';

  if (!trimmed) {
    throw new Error(`${fieldName} is required.`);
  }

  return trimmed;
}

function encodeODataKey(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error('User ID is required.');
  }

  return encodeURIComponent(trimmed.replace(/'/g, "''"));
}

function assertCustomApiUrl({
  value,
  apiServerUrl,
}: {
  value: unknown;
  apiServerUrl: string;
}): void {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Custom API Call URL is required.');
  }

  const url = value.trim();
  const odataBase = `${apiServerUrl}${ODATA_V2_PATH}`;

  if (/^https?:\/\//i.test(url)) {
    if (!URL.canParse(url)) {
      throw new Error('Custom API Call URL is not a valid URL.');
    }
    const parsed = new URL(url);
    const pathname = parsed.pathname;
    if (
      parsed.origin !== apiServerUrl ||
      parsed.username ||
      parsed.password ||
      (pathname !== ODATA_V2_PATH && !pathname.startsWith(`${ODATA_V2_PATH}/`))
    ) {
      throw new Error(
        `Custom API Call URL must start with ${odataBase}. Use a path relative to it, for example /User('admin').`,
      );
    }
    assertNoTraversal(url.slice(parsed.origin.length));
    return;
  }

  if (
    url.startsWith('//') ||
    url.startsWith('\\') ||
    /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(url)
  ) {
    throw new Error(
      `Custom API Call URL must be a path relative to ${odataBase}, for example /User('admin').`,
    );
  }

  assertNoTraversal(url);
}

function assertNoTraversal(path: string): void {
  const pathOnly = path.replace(/[\t\r\n]/g, '').split(/[?#]/, 1)[0];

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathOnly);
  } catch {
    throw new Error('Custom API Call URL contains invalid URL encoding.');
  }

  if (decodedPath.replace(/\\/g, '/').split('/').some((segment) => segment === '..' || segment === '.')) {
    throw new Error(
      'Custom API Call URL must not navigate outside the SuccessFactors OData V2 API.',
    );
  }
}

function readCustomApiUrl(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  return Reflect.get(value, 'url');
}

async function verifiedTlsDispatcher(): Promise<unknown> {
  verifiedTlsAgent ??= import('undici').then(
    ({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }),
  );
  return verifiedTlsAgent;
}

async function apiCall<T extends HttpMessageBody>({
  apiServerUrl,
  accessToken,
  method,
  path,
  queryParams,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: {
  apiServerUrl: string;
  accessToken: string;
  method: HttpMethod;
  path: string;
  queryParams?: QueryParams;
  timeoutMs?: number;
}): Promise<HttpResponse<T>> {
  const baseUrl = normalizeApiServerUrl(apiServerUrl);
  const token = requireAccessToken(accessToken);

  try {
    return await httpClient.sendRequest<T>(
      {
        method,
        url: `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`,
        authentication: {
          type: AuthenticationType.BEARER_TOKEN,
          token,
        },
        queryParams,
        headers: {
          Accept: 'application/json',
        },
        followRedirects: false,
        timeout: timeoutMs,
      },
      { dispatcher: await verifiedTlsDispatcher() },
    );
  } catch (error) {
    throw toSuccessFactorsError({ error, timeoutMs });
  }
}

function requireAccessToken(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';

  if (!trimmed) {
    throw new Error(
      'The SAP SuccessFactors connection has no access token. Reconnect the SAP SuccessFactors connection and try again.',
    );
  }

  return trimmed;
}

function toSuccessFactorsError({
  error,
  timeoutMs,
}: {
  error: unknown;
  timeoutMs?: number;
}): Error {
  if (isTimeoutError(error)) {
    const seconds = timeoutMs && timeoutMs > 0 ? Math.round(timeoutMs / 1000) : undefined;
    return new Error(
      seconds
        ? `SAP SuccessFactors did not answer within ${seconds} seconds. Try again later.`
        : 'SAP SuccessFactors did not answer in time. Try again later.',
    );
  }

  const failure = readHttpFailure(error);

  if (failure === null) {
    return error instanceof Error ? error : new Error(String(error));
  }

  const vendorMessage = readVendorMessage(failure.responseBody);
  const hint = STATUS_HINTS[failure.status] ?? 'SAP SuccessFactors request failed.';
  const message = `${hint} (HTTP ${failure.status})${vendorMessage ? ` SuccessFactors says: ${vendorMessage}` : ''}`;

  return new SuccessFactorsApiError({
    message,
    status: failure.status,
    responseBody: failure.responseBody,
  });
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const name: unknown = Reflect.get(error, 'name');
  if (name === 'AbortError' || name === 'TimeoutError') {
    return true;
  }
  const cause: unknown = Reflect.get(error, 'cause');
  if (typeof cause !== 'object' || cause === null) {
    return false;
  }
  const causeName: unknown = Reflect.get(cause, 'name');
  return causeName === 'AbortError' || causeName === 'TimeoutError';
}

function readHttpFailure(
  error: unknown,
): { status: number; responseBody: unknown } | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const response: unknown = Reflect.get(error, 'response');
  if (typeof response !== 'object' || response === null) {
    return null;
  }
  const status: unknown = Reflect.get(response, 'status');
  if (typeof status !== 'number') {
    return null;
  }
  return { status, responseBody: Reflect.get(response, 'body') };
}

function readErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const status: unknown = Reflect.get(error, 'status');
  if (typeof status === 'number') {
    return status;
  }
  return readHttpFailure(error)?.status;
}

function readVendorMessage(body: unknown): string | undefined {
  if (typeof body === 'string') {
    return truncate(body.trim());
  }
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }

  const odataError: unknown = Reflect.get(body, 'error');
  if (typeof odataError === 'object' && odataError !== null) {
    const message: unknown = Reflect.get(odataError, 'message');
    const code: unknown = Reflect.get(odataError, 'code');
    const text =
      typeof message === 'string'
        ? message
        : typeof message === 'object' && message !== null
          ? Reflect.get(message, 'value')
          : undefined;
    if (typeof text === 'string' && text.trim()) {
      return truncate(typeof code === 'string' && code ? `${text.trim()} (${code})` : text.trim());
    }
  }

  for (const key of ['error_description', 'errorMessage', 'message', 'error']) {
    const candidate: unknown = Reflect.get(body, key);
    if (typeof candidate === 'string' && candidate.trim()) {
      return truncate(candidate.trim());
    }
  }

  return undefined;
}

function truncate(value: string): string | undefined {
  if (!value) {
    return undefined;
  }
  const codePoints = Array.from(value);
  return codePoints.length > MAX_VENDOR_MESSAGE_LENGTH
    ? `${codePoints.slice(0, MAX_VENDOR_MESSAGE_LENGTH).join('')}...`
    : value;
}

class SuccessFactorsApiError extends Error {
  public readonly status: number;
  public readonly responseBody: unknown;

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
    this.name = 'SuccessFactorsApiError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

let verifiedTlsAgent: Promise<unknown> | undefined;

const ODATA_V2_PATH = '/odata/v2';
const ALLOWED_PATHS = new Set(['', ODATA_V2_PATH]);
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_VENDOR_MESSAGE_LENGTH = 500;
const SCHEMELESS_HOST_WITH_PORT = /^[^/:?#\s]+\.[^/:?#\s]+:\d+(?:[/?#]|$)/;

const SUCCESSFACTORS_API_DOMAINS = [
  'successfactors.com',
  'successfactors.eu',
  'sapsf.com',
  'sapsf.eu',
  'sapsf.cn',
  'hr.cloud.sap',
];

const STATUS_HINTS: Record<number, string> = {
  400: 'SAP SuccessFactors rejected the request.',
  401: 'SAP SuccessFactors rejected the credentials. Check the connection fields; for a saved connection, reconnect it.',
  403: 'The SuccessFactors API user lacks the permission for this request.',
  404: 'SAP SuccessFactors could not find the requested resource.',
  429: 'SAP SuccessFactors rate limit reached. Wait and try again.',
};

export const successFactorsHttp = {
  normalizeApiServerUrl,
  requireNonEmpty,
  requireAccessToken,
  encodeODataKey,
  assertCustomApiUrl,
  readCustomApiUrl,
  verifiedTlsDispatcher,
  apiCall,
  toSuccessFactorsError,
  readErrorStatus,
  ODATA_V2_PATH,
  REQUEST_TIMEOUT_MS,
};
