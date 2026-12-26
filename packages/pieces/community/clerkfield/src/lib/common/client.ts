import { AuthenticationType, HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

const BASE_URL = 'https://clerkfield.com';
const SHORT_TIMEOUT_MS = 30000;
const LONG_TIMEOUT_MS = 300000;
const WAIT_SECONDS = 20;
const MAX_SEARCH_MS = 290000;
const DEFAULT_RETRY_AFTER_SECONDS = 5;
const MAX_RETRY_AFTER_SECONDS = 15;

async function get<T>({
  apiKey,
  path,
  query = {},
  operation,
  timeoutMs = SHORT_TIMEOUT_MS,
}: {
  apiKey: string;
  path: string;
  query?: Record<string, string>;
  operation: string;
  timeoutMs?: number;
}): Promise<ClerkfieldResponse<T>> {
  try {
    const response = await httpClient.sendRequest<T>({
      method: HttpMethod.GET,
      url: `${BASE_URL}${path}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: apiKey.trim(),
      },
      headers: { Accept: 'application/json' },
      queryParams: query,
      timeout: timeoutMs,
    });
    return { status: response.status, body: response.body };
  } catch (error) {
    if (error instanceof HttpError) {
      throw toApiError({ operation, status: error.response.status, body: error.response.body });
    }
    const reason = error instanceof Error ? error.message : 'unknown network error';
    throw new Error(`Clerkfield ${operation} failed: could not reach clerkfield.com (${reason}). Try again in a moment.`);
  }
}

async function search<T>({
  apiKey,
  path,
  query,
  operation,
}: {
  apiKey: string;
  path: string;
  query: Record<string, string>;
  operation: string;
}): Promise<T> {
  const deadline = Date.now() + MAX_SEARCH_MS;
  for (;;) {
    const attempt = await searchOnce<T>({ apiKey, path, query, operation });
    if (attempt.done) {
      return attempt.body;
    }
    const delayMs = attempt.retryAfterSeconds * 1000;
    if (Date.now() + delayMs >= deadline) {
      throw new Error(
        `Clerkfield ${operation}: the state is still answering after about ${Math.round(MAX_SEARCH_MS / 60000)} minutes. Run the step again in a minute with the same inputs; Clerkfield keeps the result for 10 minutes.`,
      );
    }
    await sleep(delayMs);
  }
}

async function searchOnce<T>({
  apiKey,
  path,
  query,
  operation,
}: {
  apiKey: string;
  path: string;
  query: Record<string, string>;
  operation: string;
}): Promise<SearchAttempt<T>> {
  try {
    const response = await get<T>({
      apiKey,
      path,
      query: { ...query, wait: String(WAIT_SECONDS) },
      operation,
      timeoutMs: (WAIT_SECONDS + 40) * 1000,
    });
    if (response.status === 202) {
      return { done: false, retryAfterSeconds: retryAfter(readNumber({ source: response.body, key: 'retry_after_seconds' })) };
    }
    return { done: true, body: response.body };
  } catch (error) {
    if (error instanceof ClerkfieldApiError && error.code === 'search_timeout') {
      return { done: false, retryAfterSeconds: retryAfter(error.retryAfterSeconds) };
    }
    throw error;
  }
}

function retryAfter(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_RETRY_AFTER_SECONDS;
  }
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.round(seconds)));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildQuery(values: Record<string, string | number | boolean | null | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]): [string, string | undefined] => [key, normalizeQueryValue(value)])
      .filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

function normalizeQueryValue(value: string | number | boolean | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return undefined;
  }
  return String(value);
}

function toApiError({ operation, status, body }: { operation: string; status: number; body: unknown }): ClerkfieldApiError {
  const parsed = parseBody(body);
  const apiMessage = readString({ source: parsed, key: 'error' }) ?? (typeof parsed === 'string' && parsed.length > 0 ? parsed.slice(0, 300) : undefined);
  const detail = readString({ source: parsed, key: 'detail' });
  const code = readString({ source: parsed, key: 'code' });
  const retryable = readBoolean({ source: parsed, key: 'retryable' });
  const said = [apiMessage, detail].filter((part): part is string => part !== undefined && part.length > 0).join(' ');
  return new ClerkfieldApiError({
    message: `Clerkfield ${operation} failed: ${describeStatus({ status, code, retryable })}${said ? ` Clerkfield said: ${said}` : ''}`,
    status,
    code,
    retryAfterSeconds: readNumber({ source: parsed, key: 'retry_after_seconds' }),
  });
}

function describeStatus({ status, code, retryable }: { status: number; code: string | undefined; retryable: boolean | undefined }): string {
  if (status === 401) {
    return 'the API key was rejected. Create a key in your Clerkfield profile at https://clerkfield.com/app#profile and reconnect.';
  }
  if (status === 422 && code === 'filing_number_only') {
    return 'this state has no lien search by name; a filing opens only by its file number (status 422).';
  }
  if (status === 422 && code === 'query_too_broad') {
    return 'the name is too broad for this state; add more of the name (status 422).';
  }
  if (status === 422) {
    return 'the request was not accepted, usually because this state is not covered for this check (status 422). Run Get Coverage to see what each state supports.';
  }
  if (status === 503 || status === 502 || status === 504) {
    const again = retryable === false ? 'Retrying soon is unlikely to help.' : 'Try again in a few minutes.';
    return `the state's own site did not answer (status ${status}${code ? `, ${code}` : ''}). ${again}`;
  }
  return `Clerkfield returned status ${status}${code ? ` (${code})` : ''}.`;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString({ source, key }: { source: unknown; key: string }): string | undefined {
  if (!isRecord(source)) {
    return undefined;
  }
  const value = source[key];
  return typeof value === 'string' ? value : undefined;
}

function readNumber({ source, key }: { source: unknown; key: string }): number | undefined {
  if (!isRecord(source)) {
    return undefined;
  }
  const value = source[key];
  return typeof value === 'number' ? value : undefined;
}

function readBoolean({ source, key }: { source: unknown; key: string }): boolean | undefined {
  if (!isRecord(source)) {
    return undefined;
  }
  const value = source[key];
  return typeof value === 'boolean' ? value : undefined;
}

class ClerkfieldApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  constructor({ message, status, code, retryAfterSeconds }: { message: string; status: number; code: string | undefined; retryAfterSeconds: number | undefined }) {
    super(message);
    this.name = 'ClerkfieldApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const clerkfieldBaseUrl = BASE_URL;

export const clerkfieldApi = {
  get,
  search,
  buildQuery,
  isRecord,
  readString,
  longTimeoutMs: LONG_TIMEOUT_MS,
};

export { ClerkfieldApiError };

export type ClerkfieldResponse<T> = {
  status: number;
  body: T;
};

type SearchAttempt<T> = { done: true; body: T } | { done: false; retryAfterSeconds: number };
