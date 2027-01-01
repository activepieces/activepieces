import {
  HttpError,
  HttpHeaders,
  HttpMethod,
  HttpRequest,
  QueryParams,
  httpClient,
} from '@activepieces/pieces-common';

export const LXMONE_API_BASE_URL = 'https://lxmone.xyz';

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DEFAULT_MAX_WAIT_MS = 180_000;
const DEFAULT_TRANSIENT_BASE_BACKOFF_MS = 2_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
const DEFAULT_MAX_TRANSIENT_RETRIES = 5;

const TERMINAL_SUCCESS_STATUSES = new Set([
  'completed',
  'succeeded',
  'success',
  'done',
]);

const TERMINAL_HALT_STATUSES = new Set([
  'unverified',
  'failed',
  'error',
  'cancelled',
  'canceled',
]);

export type LxmoneAuthValue = string | { secret_text: string };

export interface LxmoneRequestParams {
  apiKey?: string;
  method: HttpMethod;
  path: string;
  queryParams?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  idempotencyKey?: string;
  responseType?: HttpRequest['responseType'];
  timeoutMs?: number;
}

export interface LxmoneResponse<T> {
  status: number;
  headers: HttpHeaders;
  body: T;
}

export interface NormalizedVideoTask {
  taskId: string;
  status: string;
  videoUrl: string | null;
  progress: number | null;
  error: string | null;
  raw: unknown;
}

export interface PollVideoTaskOptions {
  apiKey: string;
  taskId: string;
  pollIntervalMs?: number;
  maxWaitMs?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  maxTransientRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
}

export interface PolledVideoTaskResult extends NormalizedVideoTask {
  timedOut: boolean;
  pollAttempts: number;
}

export class LxmoneApiError extends Error {
  readonly status: number;
  readonly responseBody: unknown;
  readonly retryAfterMs: number | null;
  readonly taskStatus: string | null;

  constructor(params: {
    message: string;
    status: number;
    responseBody?: unknown;
    retryAfterMs?: number | null;
    taskStatus?: string | null;
  }) {
    super(params.message);
    this.name = 'LxmoneApiError';
    this.status = params.status;
    this.responseBody = params.responseBody;
    this.retryAfterMs = params.retryAfterMs ?? null;
    this.taskStatus = params.taskStatus ?? null;
  }
}

export function resolveApiKey(auth: LxmoneAuthValue): string {
  const raw = typeof auth === 'string' ? auth : auth.secret_text;
  return raw.trim();
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function cleanQueryParams(
  params?: Record<string, string | number | boolean | undefined>
): QueryParams | undefined {
  if (!params) {
    return undefined;
  }
  const cleaned: QueryParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      cleaned[key] = String(value);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function extractErrorDetail(body: unknown): string | null {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 300) : null;
  }
  if (!isRecord(body)) {
    return null;
  }
  const direct =
    readNonEmptyString(body['message']) ??
    readNonEmptyString(body['error_description']) ??
    readNonEmptyString(body['detail']);
  if (direct) {
    return direct.slice(0, 300);
  }
  const nestedError = body['error'];
  if (typeof nestedError === 'string') {
    return readNonEmptyString(nestedError)?.slice(0, 300) ?? null;
  }
  if (isRecord(nestedError)) {
    const nestedMsg =
      readNonEmptyString(nestedError['message']) ??
      readNonEmptyString(nestedError['detail']) ??
      readNonEmptyString(nestedError['code']);
    if (nestedMsg) {
      return nestedMsg.slice(0, 300);
    }
  }
  return null;
}

function parseRetryAfterMs(headers: HttpHeaders | undefined): number | null {
  if (!headers) {
    return null;
  }
  for (const [key, rawValue] of Object.entries(headers)) {
    if (key.toLowerCase() !== 'retry-after' || rawValue === undefined) {
      continue;
    }
    const headerVal = Array.isArray(rawValue) ? rawValue[0] : rawValue;
    if (!headerVal) {
      continue;
    }
    const seconds = Number(headerVal);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.round(seconds * 1000);
    }
    const dateMs = Date.parse(headerVal);
    if (Number.isFinite(dateMs)) {
      return Math.max(0, dateMs - Date.now());
    }
  }
  return null;
}

function buildErrorMessage(status: number, body: unknown): string {
  const detail = extractErrorDetail(body);
  if (status === 401 || status === 403) {
    return detail
      ? `lxmone.xyz authentication failed (HTTP ${status}): ${detail}`
      : `lxmone.xyz rejected the API key (HTTP ${status}). Verify your API key and try again.`;
  }
  if (status === 404) {
    return detail
      ? `lxmone.xyz resource not found (HTTP 404): ${detail}`
      : 'lxmone.xyz resource not found (HTTP 404).';
  }
  if (status === 409) {
    return detail
      ? `lxmone.xyz request conflict (HTTP 409): ${detail}`
      : 'lxmone.xyz returned a temporary conflict (HTTP 409).';
  }
  if (status === 429) {
    return detail
      ? `lxmone.xyz rate limit exceeded (HTTP 429): ${detail}`
      : 'lxmone.xyz rate limit exceeded (HTTP 429).';
  }
  return detail
    ? `lxmone.xyz API request failed (HTTP ${status}): ${detail}`
    : `lxmone.xyz API request failed (HTTP ${status}).`;
}

export function extractTaskId(body: unknown): string | null {
  if (!isRecord(body)) {
    return null;
  }
  const direct =
    readNonEmptyString(body['id']) ??
    readNonEmptyString(body['task_id']) ??
    readNonEmptyString(body['request_id']);
  if (direct) {
    return direct;
  }
  const data = body['data'];
  if (isRecord(data)) {
    return (
      readNonEmptyString(data['id']) ??
      readNonEmptyString(data['task_id']) ??
      readNonEmptyString(data['request_id'])
    );
  }
  return null;
}

export function extractVideoUrl(body: unknown): string | null {
  if (!isRecord(body)) {
    return null;
  }
  const metadata = body['metadata'];
  if (isRecord(metadata)) {
    const directMeta =
      readNonEmptyString(metadata['direct_url']) ??
      readNonEmptyString(metadata['video_url']) ??
      readNonEmptyString(metadata['url']);
    if (directMeta) {
      return directMeta;
    }
  }
  const direct =
    readNonEmptyString(body['video_url']) ??
    readNonEmptyString(body['url']) ??
    readNonEmptyString(body['output_url']);
  if (direct) {
    return direct;
  }
  const output = body['output'];
  if (Array.isArray(output) && output.length > 0) {
    const first = readNonEmptyString(output[0]);
    if (first) {
      return first;
    }
  }
  const data = body['data'];
  if (isRecord(data)) {
    return (
      readNonEmptyString(data['video_url']) ??
      readNonEmptyString(data['url']) ??
      readNonEmptyString(data['output_url'])
    );
  }
  return null;
}

export function normalizeVideoTask(
  body: unknown,
  fallbackTaskId: string
): NormalizedVideoTask {
  const record = isRecord(body) ? body : {};
  const nestedData = isRecord(record['data']) ? record['data'] : null;

  const taskId = extractTaskId(record) ?? fallbackTaskId;
  const rawStatus =
    readNonEmptyString(record['status']) ??
    (nestedData ? readNonEmptyString(nestedData['status']) : null) ??
    'unknown';
  const progress =
    readFiniteNumber(record['progress']) ??
    (nestedData ? readFiniteNumber(nestedData['progress']) : null);
  const error =
    extractErrorDetail(record['error']) ??
    (nestedData ? extractErrorDetail(nestedData['error']) : null) ??
    readNonEmptyString(record['failure_reason']);

  return {
    taskId,
    status: rawStatus,
    videoUrl: extractVideoUrl(record),
    progress,
    error,
    raw: body,
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request<T>(
  params: LxmoneRequestParams
): Promise<LxmoneResponse<T>> {
  if (!params.path.startsWith('/')) {
    throw new Error(`Invalid lxmone.xyz API path: ${params.path}`);
  }

  const headers: HttpHeaders = {
    Accept:
      params.responseType === 'arraybuffer'
        ? '*/*'
        : 'application/json',
  };

  if (params.apiKey !== undefined) {
    const key = params.apiKey.trim();
    if (key.length === 0) {
      throw new LxmoneApiError({
        message: 'lxmone.xyz API key must not be empty.',
        status: 401,
      });
    }
    headers['Authorization'] = `Bearer ${key}`;
  }

  if (params.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const trimmedIdempotencyKey = params.idempotencyKey?.trim();
  if (trimmedIdempotencyKey) {
    headers['Idempotency-Key'] = trimmedIdempotencyKey;
  }

  const queryParams = cleanQueryParams(params.queryParams);

  try {
    // Strictly single-attempt (retries: 0) and followRedirects: false so
    // billable POSTs are never blindly retried and Bearer credentials are never
    // forwarded across redirects.
    const response = await httpClient.sendRequest<T>({
      method: params.method,
      url: `${LXMONE_API_BASE_URL}${params.path}`,
      headers,
      followRedirects: false,
      retries: 0,
      redactBodyInErrors: true,
      timeout: params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(queryParams ? { queryParams } : {}),
      ...(params.body !== undefined ? { body: params.body } : {}),
      ...(params.responseType ? { responseType: params.responseType } : {}),
    });

    if (response.status >= 300 && response.status < 400) {
      throw new LxmoneApiError({
        message: `lxmone.xyz returned an unexpected redirect (HTTP ${response.status}). Redirects are not followed automatically to protect API credentials.`,
        status: response.status,
        responseBody: response.body,
      });
    }

    return {
      status: response.status,
      headers: response.headers ?? {},
      body: response.body,
    };
  } catch (error) {
    if (error instanceof LxmoneApiError) {
      throw error;
    }
    if (error instanceof HttpError) {
      const status = error.response.status;
      const responseBody = error.response.body;
      throw new LxmoneApiError({
        message: buildErrorMessage(status, responseBody),
        status,
        responseBody,
      });
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new LxmoneApiError({
      message: `lxmone.xyz request failed: ${detail}`,
      status: 0,
    });
  }
}

async function validateApiKey(
  apiKey: string
): Promise<{ valid: true } | { valid: false; error: string }> {
  const trimmed = apiKey.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      error: 'Enter a valid lxmone.xyz API key.',
    };
  }

  try {
    await request<unknown>({
      apiKey: trimmed,
      method: HttpMethod.GET,
      path: '/v1/models',
      timeoutMs: 15_000,
    });
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      error:
        error instanceof Error
          ? error.message
          : 'Could not validate the lxmone.xyz API key.',
    };
  }
}

async function getVideoTask(params: {
  apiKey: string;
  taskId: string;
  timeoutMs?: number;
}): Promise<NormalizedVideoTask> {
  const trimmedTaskId = params.taskId.trim();
  if (trimmedTaskId.length === 0) {
    throw new Error('Task ID must not be empty.');
  }
  if (trimmedTaskId.includes('/') || trimmedTaskId.includes('..')) {
    throw new Error('Task ID contains invalid path characters.');
  }

  const response = await request<unknown>({
    apiKey: params.apiKey,
    method: HttpMethod.GET,
    path: `/v1/videos/${encodeURIComponent(trimmedTaskId)}`,
    timeoutMs: params.timeoutMs,
  });

  return normalizeVideoTask(response.body, trimmedTaskId);
}

async function pollVideoTask(
  options: PollVideoTaskOptions
): Promise<PolledVideoTaskResult> {
  const pollIntervalMs = Math.max(
    1_000,
    Math.min(60_000, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS)
  );
  const maxWaitMs = Math.max(
    1_000,
    Math.min(600_000, options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS)
  );
  const baseBackoffMs = Math.max(
    100,
    options.baseBackoffMs ?? DEFAULT_TRANSIENT_BASE_BACKOFF_MS
  );
  const maxBackoffMs = Math.max(
    baseBackoffMs,
    options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS
  );
  const maxTransientRetries = Math.max(
    1,
    options.maxTransientRetries ?? DEFAULT_MAX_TRANSIENT_RETRIES
  );
  const sleepFn = options.sleepFn ?? defaultSleep;
  const nowFn = options.nowFn ?? Date.now;

  const deadline = nowFn() + maxWaitMs;
  let pollAttempts = 0;
  let consecutiveTransientErrors = 0;
  let lastTask: NormalizedVideoTask = {
    taskId: options.taskId,
    status: 'queued',
    videoUrl: null,
    progress: null,
    error: null,
    raw: null,
  };

  while (true) {
    pollAttempts += 1;
    try {
      const task = await getVideoTask({
        apiKey: options.apiKey,
        taskId: options.taskId,
      });
      consecutiveTransientErrors = 0;
      lastTask = task;

      const normalizedStatus = task.status.toLowerCase();
      if (TERMINAL_SUCCESS_STATUSES.has(normalizedStatus)) {
        return {
          ...task,
          timedOut: false,
          pollAttempts,
        };
      }

      if (TERMINAL_HALT_STATUSES.has(normalizedStatus)) {
        const reason = task.error ? `: ${task.error}` : '';
        throw new LxmoneApiError({
          message: `lxmone.xyz video task ${task.taskId} halted with status "${task.status}"${reason}. Do not blindly resubmit without checking task billing status.`,
          status: 422,
          responseBody: task.raw,
          taskStatus: normalizedStatus,
        });
      }

      const remainingMs = deadline - nowFn();
      if (remainingMs <= 0) {
        return {
          ...lastTask,
          timedOut: true,
          pollAttempts,
        };
      }

      await sleepFn(Math.min(pollIntervalMs, remainingMs));
    } catch (error) {
      if (
        error instanceof LxmoneApiError &&
        (error.status === 429 || error.status === 409)
      ) {
        consecutiveTransientErrors += 1;
        if (consecutiveTransientErrors > maxTransientRetries) {
          throw new LxmoneApiError({
            message: `lxmone.xyz polling aborted after ${maxTransientRetries} consecutive HTTP ${error.status} responses for task ${options.taskId}.`,
            status: error.status,
            responseBody: error.responseBody,
          });
        }
        const remainingMs = deadline - nowFn();
        if (remainingMs <= 0) {
          return {
            ...lastTask,
            timedOut: true,
            pollAttempts,
          };
        }
        const exponentialDelay = Math.min(
          maxBackoffMs,
          baseBackoffMs * 2 ** (consecutiveTransientErrors - 1)
        );
        const delayMs =
          error.retryAfterMs !== null
            ? Math.min(maxBackoffMs, Math.max(baseBackoffMs, error.retryAfterMs))
            : exponentialDelay;
        await sleepFn(Math.min(delayMs, remainingMs));
        continue;
      }

      throw error;
    }
  }
}

export const lxmoneClient = {
  request,
  validateApiKey,
  getVideoTask,
  pollVideoTask,
  extractTaskId,
  extractVideoUrl,
  normalizeVideoTask,
  parseRetryAfterMs,
};
