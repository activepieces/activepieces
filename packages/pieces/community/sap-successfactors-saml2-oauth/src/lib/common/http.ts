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

  const schemelessPort = SCHEMELESS_HOST_WITH_PORT.exec(trimmed)?.[1];

  if (schemelessPort !== undefined && schemelessPort !== DEFAULT_HTTPS_PORT) {
    throw new Error(
      'API Server URL must not include a port. Enter it as https://<host> without the port, for example https://api4.successfactors.com.',
    );
  }

  const withScheme = schemelessPort === undefined && /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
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
  const timeout = classifyTimeout(error);

  if (timeout === 'request') {
    const duration = describeDuration(timeoutMs);
    return new Error(
      duration
        ? `SAP SuccessFactors did not answer within ${duration}. Try again later.`
        : NO_ANSWER_IN_TIME_MESSAGE,
    );
  }

  if (timeout === 'connect') {
    return new Error(
      'Could not connect to SAP SuccessFactors in time. Check the API Server URL and try again.',
    );
  }

  if (timeout === 'response') {
    return new Error(NO_ANSWER_IN_TIME_MESSAGE);
  }

  const failure = readHttpFailure(error);

  if (failure === null) {
    const networkCause = readNetworkFailureCause(error);
    if (networkCause !== null) {
      return new Error(
        networkCause
          ? `Could not reach SAP SuccessFactors: ${networkCause}`
          : 'Could not reach SAP SuccessFactors.',
      );
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  const vendorMessage = readVendorMessage(failure.responseBody);
  const hint = STATUS_HINTS[failure.status] ?? 'SAP SuccessFactors request failed.';

  return new SuccessFactorsApiError({
    message: formatHttpFailure({ hint, status: failure.status, vendorMessage }),
    status: failure.status,
    responseBody: failure.responseBody,
    vendorMessage,
  });
}

function formatHttpFailure({
  hint,
  status,
  vendorMessage,
}: {
  hint: string;
  status: number;
  vendorMessage: string | undefined;
}): string {
  return `${hint} (HTTP ${status})${vendorMessage ? ` SuccessFactors says: ${vendorMessage}` : ''}`;
}

function describeDuration(timeoutMs: number | undefined): string | undefined {
  if (!timeoutMs || timeoutMs <= 0) {
    return undefined;
  }
  if (timeoutMs < 1000) {
    const milliseconds = Math.max(1, Math.round(timeoutMs));
    return milliseconds === 1 ? '1 millisecond' : `${milliseconds} milliseconds`;
  }
  const seconds = timeoutMs / 1000;
  if (Number.isInteger(seconds)) {
    return seconds === 1 ? '1 second' : `${seconds} seconds`;
  }
  return `${seconds.toFixed(1)} seconds`;
}

function readCause(error: unknown): object | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const cause: unknown = Reflect.get(error, 'cause');
  return typeof cause === 'object' && cause !== null ? cause : null;
}

function readNetworkFailureCause(error: unknown): string | null {
  if (!(error instanceof TypeError) || error.message !== 'fetch failed') {
    return null;
  }
  const cause = readCause(error);
  if (cause === null) {
    return '';
  }
  const message: unknown = Reflect.get(cause, 'message');
  if (typeof message === 'string' && message.trim()) {
    return truncate(message.trim()) ?? '';
  }
  const code: unknown = Reflect.get(cause, 'code');
  return typeof code === 'string' ? code : '';
}

function classifyTimeout(error: unknown): 'request' | 'connect' | 'response' | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const name: unknown = Reflect.get(error, 'name');
  if (isAbortName(name)) {
    return 'request';
  }
  const cause = readCause(error);
  if (cause === null) {
    return null;
  }
  const causeName: unknown = Reflect.get(cause, 'name');
  if (isAbortName(causeName)) {
    return 'request';
  }
  if (!(error instanceof TypeError)) {
    return null;
  }
  const causeCode: unknown = Reflect.get(cause, 'code');
  if (causeName === 'ConnectTimeoutError' || causeCode === 'UND_ERR_CONNECT_TIMEOUT') {
    return 'connect';
  }
  if (
    (typeof causeName === 'string' && UNDICI_RESPONSE_TIMEOUT_NAMES.has(causeName)) ||
    (typeof causeCode === 'string' && UNDICI_RESPONSE_TIMEOUT_CODES.has(causeCode))
  ) {
    return 'response';
  }
  return null;
}

function isAbortName(name: unknown): boolean {
  return name === 'AbortError' || name === 'TimeoutError';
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
    const fromJson = JSON_OBJECT_START.test(body) ? readVendorMessage(parseJsonObject(body)) : undefined;
    return fromJson ?? truncate(MARKUP_START.test(body) ? stripMarkup(body) : body.trim());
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

function parseJsonObject(value: string): object | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function stripMarkup(value: string): string {
  const withoutTags = value
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|nbsp);/gi, (entity, name: string) =>
      decodeEntity({ entity, name }),
    )
    .replace(/&amp;/gi, '&');
}

function decodeEntity({ entity, name }: { entity: string; name: string }): string {
  const lower = name.toLowerCase();
  const named = NAMED_ENTITIES[lower];
  if (named !== undefined) {
    return named;
  }
  const codePoint = lower.startsWith('#x')
    ? Number.parseInt(lower.slice(2), 16)
    : Number.parseInt(lower.slice(1), 10);
  const valid =
    Number.isInteger(codePoint) &&
    codePoint > 0 &&
    codePoint <= MAX_CODE_POINT &&
    (codePoint < SURROGATE_START || codePoint > SURROGATE_END);
  return valid ? String.fromCodePoint(codePoint) : entity;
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
  public readonly body: unknown;
  public readonly vendorMessage: string | undefined;

  constructor({
    message,
    status,
    responseBody,
    vendorMessage,
  }: {
    message: string;
    status: number;
    responseBody: unknown;
    vendorMessage: string | undefined;
  }) {
    super(message);
    this.name = 'SuccessFactorsApiError';
    this.status = status;
    this.responseBody = responseBody;
    this.body = responseBody;
    this.vendorMessage = vendorMessage;
  }
}

let verifiedTlsAgent: Promise<unknown> | undefined;

const ODATA_V2_PATH = '/odata/v2';
const ALLOWED_PATHS = new Set(['', ODATA_V2_PATH]);
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_VENDOR_MESSAGE_LENGTH = 500;
const SCHEMELESS_HOST_WITH_PORT = /^[^/:?#\s]+\.[^/:?#\s]+:(\d+)(?:[/?#]|$)/;
const DEFAULT_HTTPS_PORT = '443';
const MARKUP_START = /^\s*</;
const UNDICI_RESPONSE_TIMEOUT_NAMES = new Set(['HeadersTimeoutError', 'BodyTimeoutError']);
const UNDICI_RESPONSE_TIMEOUT_CODES = new Set(['UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);
const NO_ANSWER_IN_TIME_MESSAGE = 'SAP SuccessFactors did not answer in time. Try again later.';
const JSON_OBJECT_START = /^\s*\{/;

const MAX_CODE_POINT = 0x10ffff;
const SURROGATE_START = 0xd800;
const SURROGATE_END = 0xdfff;
const NAMED_ENTITIES: Record<string, string> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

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
  401: 'SAP SuccessFactors rejected the credentials. Reconnect the connection; if it still fails, check its company ID, API key, user ID, private key and certificate.',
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
  formatHttpFailure,
  SuccessFactorsApiError,
  ODATA_V2_PATH,
};
