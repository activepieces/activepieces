export const DEFAULT_BASE_URL = 'https://api.lusor.ai';
export const DEFAULT_POLL_INTERVAL_SECONDS = 2;
export const DEFAULT_TIMEOUT_SECONDS = 180;
export const MAX_TIMEOUT_SECONDS = 900;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const TASK_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const REQUEST_KEY_RE = /^[\x21-\x7e]{1,255}$/;
const SNAPSHOT_REF_RE = /^@?(?:s(?:0|[1-9][0-9]*):)?e(?:0|[1-9][0-9]*)$/;
// eslint-disable-next-line no-control-regex
const CONTROL_OR_SPACE_RE = /[\s\x00-\x1f\x7f]/;

const ALLOWED_DIRECT_TYPES = new Set([
  'tap',
  'fill',
  'swipe',
  'type',
  'key',
  'clear',
  'back',
  'home',
  'recent',
  'openApp',
  'stopApp',
  'openUrl',
  'setClipboard',
  'wait',
  'screenshot',
  'state',
]);

export const STANDARD_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'cancelled',
]);

export const AGENT_TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'cancelled',
  'awaiting_human',
]);

export type BaseUrlValidationResult =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly error: string };

export class LusorClientError extends Error {
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly taskId?: string;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      errorCode?: string;
      taskId?: string;
    },
  ) {
    super(message);
    this.name = 'LusorClientError';
    this.statusCode = options?.statusCode;
    this.errorCode = options?.errorCode;
    this.taskId = options?.taskId;
  }
}

export class LusorTimeoutError extends LusorClientError {
  constructor(message: string, taskId?: string) {
    super(message, { errorCode: 'timeout', taskId });
    this.name = 'LusorTimeoutError';
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseBaseUrl(raw: unknown): BaseUrlValidationResult {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, url: DEFAULT_BASE_URL };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Base URL must be a string.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, url: DEFAULT_BASE_URL };
  }
  if (CONTROL_OR_SPACE_RE.test(trimmed)) {
    return {
      ok: false,
      error: 'Base URL must not contain whitespace or control characters.',
    };
  }
  if (trimmed.includes('?') || trimmed.includes('#')) {
    return {
      ok: false,
      error: 'Base URL must not contain query strings or fragments.',
    };
  }
  if (trimmed.includes('@')) {
    return {
      ok: false,
      error: 'Base URL must not contain embedded credentials or "@" delimiters.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Base URL is not a valid URL.' };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return {
      ok: false,
      error: 'Base URL must not contain embedded credentials.',
    };
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    return {
      ok: false,
      error: 'Base URL must not contain query strings or fragments.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isHttps = parsed.protocol === 'https:';
  const isLoopbackHttp = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(host);

  if (!isHttps && !isLoopbackHttp) {
    return {
      ok: false,
      error:
        'Base URL must use https://, or http:// strictly on loopback (localhost, 127.0.0.1, ::1, [::1]).',
    };
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

export function validateBaseUrl(raw: unknown): string {
  const result = parseBaseUrl(raw);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.url;
}

export function validateApiKey(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Lusor API key is required.');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || CONTROL_OR_SPACE_RE.test(trimmed)) {
    throw new Error(
      'Lusor API key must be a non-empty token without whitespace or control characters.',
    );
  }
  return trimmed;
}

export function validateTaskId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Task ID must be a non-empty string.');
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed === '.' ||
    trimmed === '..' ||
    !TASK_ID_RE.test(trimmed)
  ) {
    throw new Error('Task ID contains invalid characters.');
  }
  return trimmed;
}

export function validateRequestKey(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new Error(
      'Request Key must be 1 to 255 visible ASCII characters with no spaces.',
    );
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (!REQUEST_KEY_RE.test(trimmed)) {
    throw new Error(
      'Request Key must be 1 to 255 visible ASCII characters with no spaces.',
    );
  }
  return trimmed;
}

export function validateMaxCredits(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  const parsed = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof parsed !== 'number' || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error('Max Credits must be a whole number of at least 1.');
  }
  return parsed;
}

export function redactSecret(text: string, secret: string): string {
  let output = text;
  const trimmed = secret.trim();
  if (trimmed.length > 0) {
    output = output.split(trimmed).join('[REDACTED]');
  }
  if (secret.length > 0 && secret !== trimmed) {
    output = output.split(secret).join('[REDACTED]');
  }
  output = output.replace(/(x-api-key\s*[:=]\s*)([^\s"',;]+)/gi, '$1[REDACTED]');
  output = output.replace(
    /(authorization\s*[:=]\s*bearer\s+)([^\s"',;]+)/gi,
    '$1[REDACTED]',
  );
  return output;
}

function validateNonNegativeInt(fieldName: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a 0-based non-negative integer.`);
  }
  return value;
}

function validateSnapshotRef(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !SNAPSHOT_REF_RE.test(value.trim())) {
    throw new Error(
      `${fieldName} must be a 0-based generational snapshot ref such as "e0" or "s1:e0".`,
    );
  }
  return value.trim();
}

export function validateDirectAction(action: unknown): Record<string, unknown> {
  if (!isPlainObject(action)) {
    throw new Error('Each direct action must be a JSON object.');
  }
  const actionType = action['type'];
  if (typeof actionType !== 'string' || !ALLOWED_DIRECT_TYPES.has(actionType)) {
    throw new Error(`Unsupported direct action type "${String(actionType)}".`);
  }

  if (actionType === 'tap') {
    const ref = action['ref'];
    const text = action['text'];
    const desc = action['desc'];
    const res = action['res'];
    const x = action['x'];
    const y = action['y'];
    const index = action['index'];
    const seq = action['seq'];

    const hasRef = typeof ref === 'string' && ref.trim().length > 0;
    const hasSelector =
      (typeof text === 'string' && text.trim().length > 0) ||
      (typeof desc === 'string' && desc.trim().length > 0) ||
      (typeof res === 'string' && res.trim().length > 0);
    const hasCoords =
      typeof x === 'number' &&
      Number.isFinite(x) &&
      x >= 0 &&
      typeof y === 'number' &&
      Number.isFinite(y) &&
      y >= 0;

    if (index !== undefined) {
      if (!hasSelector) {
        throw new Error(
          'Legacy 1-based bare index tap targeting is unsupported. Use a generational ref ("e0"), a 0-based selector ({text|desc|res, index}), or coordinates ({x, y}).',
        );
      }
      validateNonNegativeInt('index', index);
    }
    if (ref !== undefined) {
      validateSnapshotRef(ref, 'ref');
    }
    if (seq !== undefined) {
      validateNonNegativeInt('seq', seq);
    }
    if (!hasRef && !hasSelector && !hasCoords) {
      throw new Error(
        'Tap action requires a snapshot ref ("e0"), a selector (text, desc, or res), or coordinates (x, y).',
      );
    }
  }

  if (actionType === 'fill') {
    const index = action['index'];
    const selector = action['selector'];
    const ref = action['ref'];
    const seq = action['seq'];
    const text = action['text'];

    if (index !== undefined) {
      if (selector !== undefined) {
        throw new Error(
          'Top-level fill.index is unsupported when selector is present. Put 0-based index inside selector ({text|desc|res, index}).',
        );
      }
      throw new Error(
        'Legacy 1-based bare index fill targeting is unsupported. Use a generational ref ("e0") or a declarative selector ({text|desc|res, index}).',
      );
    }
    const hasRef = ref !== undefined;
    const hasSelector = selector !== undefined;
    if (hasRef) {
      validateSnapshotRef(ref, 'ref');
    }
    if (seq !== undefined) {
      validateNonNegativeInt('seq', seq);
    }
    if (hasSelector) {
      if (!isPlainObject(selector)) {
        throw new Error('Fill selector must be a JSON object.');
      }
      const selectorKeys = ['text', 'desc', 'res'].filter(
        (key) =>
          typeof selector[key] === 'string' &&
          String(selector[key]).trim().length > 0,
      );
      if (selectorKeys.length !== 1) {
        throw new Error(
          'Fill selector requires exactly one of text, desc, or res.',
        );
      }
      if (selector['index'] !== undefined) {
        validateNonNegativeInt('selector.index', selector['index']);
      }
    }
    if (!hasRef && !hasSelector) {
      throw new Error(
        'Fill action requires a snapshot ref ("e0") or a declarative selector.',
      );
    }
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error('Fill action requires non-empty text.');
    }
  }

  return action;
}

export function validateDirectActions(
  direct: unknown,
): Record<string, unknown> | Record<string, unknown>[] {
  if (Array.isArray(direct)) {
    if (direct.length < 1 || direct.length > 100) {
      throw new Error(
        'Direct actions array must contain between 1 and 100 actions.',
      );
    }
    return direct.map((entry) => validateDirectAction(entry));
  }
  return validateDirectAction(direct);
}

export interface LusorClientOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly fetchFn?: typeof fetch;
  readonly sleepFn?: (ms: number) => Promise<void>;
  readonly nowFn?: () => number;
}

export interface PollOptions {
  readonly wait?: boolean;
  readonly pollIntervalSeconds?: number;
  readonly timeoutSeconds?: number;
  readonly workspaceId?: string;
  readonly expiresIn?: number;
  readonly idempotencyKey?: string;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function validatePositiveSeconds(
  name: string,
  value: number,
  maximum?: number,
): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number of seconds.`);
  }
  if (maximum !== undefined && value > maximum) {
    return maximum;
  }
  return value;
}

export class LusorClient {
  readonly baseUrl: string;
  readonly #apiKey: string;
  readonly #fetchFn: typeof fetch;
  readonly #sleepFn: (ms: number) => Promise<void>;
  readonly #nowFn: () => number;

  constructor(options: LusorClientOptions) {
    this.#apiKey = validateApiKey(options.apiKey);
    this.baseUrl = validateBaseUrl(options.baseUrl);
    this.#fetchFn = options.fetchFn ?? globalThis.fetch;
    this.#sleepFn = options.sleepFn ?? defaultSleep;
    this.#nowFn = options.nowFn ?? Date.now;
  }

  toString(): string {
    return `LusorClient(baseUrl=${this.baseUrl})`;
  }

  toJSON(): { baseUrl: string } {
    return { baseUrl: this.baseUrl };
  }

  async requestJson(
    method: 'GET' | 'POST',
    path: string,
    options?: {
      body?: Record<string, unknown>;
      query?: Record<string, string | number | undefined>;
      idempotencyKey?: string;
    },
  ): Promise<Record<string, unknown>> {
    if (!path.startsWith('/v1/')) {
      throw new Error('API path must start with /v1/.');
    }

    const url = new URL(`${this.baseUrl}${path}`);
    if (options?.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && String(value).length > 0) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      'X-Api-Key': this.#apiKey,
      Accept: 'application/json',
      'User-Agent': 'activepieces-piece-lusor/0.0.1',
    };
    const safeIdempotencyKey = validateRequestKey(options?.idempotencyKey);
    if (safeIdempotencyKey !== undefined) {
      headers['Idempotency-Key'] = safeIdempotencyKey;
    }

    let serializedBody: string | undefined;
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      // INVARIANT: Redirects stay manual so X-Api-Key is never forwarded across origins.
      response = await this.#fetchFn(url.toString(), {
        method,
        headers,
        body: serializedBody,
        redirect: 'manual',
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new LusorClientError(
        `Lusor API request failed: ${redactSecret(rawMessage, this.#apiKey)}`,
      );
    }

    if (
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400)
    ) {
      throw new LusorClientError(
        `Lusor API returned redirect HTTP ${response.status}; redirects are blocked to protect API keys.`,
        { statusCode: response.status, errorCode: 'redirect_blocked' },
      );
    }

    const rawText = await response.text();
    let payload: unknown = null;
    if (rawText.length > 0) {
      try {
        payload = JSON.parse(rawText) as unknown;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      let errorCode: string | undefined;
      let detail = `HTTP ${response.status}`;
      if (isPlainObject(payload)) {
        const rawError = payload['error'];
        const rawMessage = payload['message'];
        if (typeof rawError === 'string' && rawError.length > 0) {
          errorCode = redactSecret(rawError, this.#apiKey);
        }
        if (typeof rawMessage === 'string' && rawMessage.length > 0) {
          detail = rawMessage;
        } else if (errorCode) {
          detail = errorCode;
        }
      } else if (rawText.length > 0) {
        detail = rawText.slice(0, 300);
      }
      throw new LusorClientError(
        `Lusor API error (${response.status}): ${redactSecret(detail, this.#apiKey)}`,
        { statusCode: response.status, errorCode },
      );
    }

    if (!isPlainObject(payload)) {
      throw new LusorClientError(
        `Lusor API returned an unexpected non-object response for ${method} ${path}.`,
        { statusCode: response.status },
      );
    }

    return payload;
  }

  async verifyCredentials(): Promise<Record<string, unknown>> {
    return this.requestJson('GET', '/v1/me');
  }

  async listPhones(workspaceId?: string): Promise<Record<string, unknown>> {
    return this.requestJson('GET', '/v1/devices', {
      query: workspaceId ? { workspaceId } : undefined,
    });
  }

  async pollTask(
    statusPath: string,
    taskId: string,
    terminalStatuses: ReadonlySet<string>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    const intervalSec = validatePositiveSeconds(
      'pollIntervalSeconds',
      options?.pollIntervalSeconds ?? DEFAULT_POLL_INTERVAL_SECONDS,
    );
    const timeoutSec = validatePositiveSeconds(
      'timeoutSeconds',
      options?.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS,
      MAX_TIMEOUT_SECONDS,
    );
    const deadlineMs = this.#nowFn() + timeoutSec * 1000;
    let lastStatus = 'processing';

    for (;;) {
      const result = await this.requestJson('GET', `${statusPath}/${safeId}`, {
        query: {
          workspaceId: options?.workspaceId,
          expiresIn: options?.expiresIn,
        },
      });
      const status = result['status'];
      if (typeof status === 'string' && status.length > 0) {
        lastStatus = status;
      }
      if (typeof status === 'string' && terminalStatuses.has(status)) {
        return { id: safeId, ...result };
      }
      const remainingMs = deadlineMs - this.#nowFn();
      if (remainingMs <= 0) {
        throw new LusorTimeoutError(
          `Lusor task ${safeId} did not finish within ${timeoutSec}s (last status: ${lastStatus}). Check status by task ID instead of starting a duplicate.`,
          safeId,
        );
      }
      await this.#sleepFn(Math.min(intervalSec * 1000, remainingMs));
    }
  }

  async #startAndMaybePoll(
    path: string,
    payload: Record<string, unknown>,
    terminalStatuses: ReadonlySet<string>,
    options?: PollOptions & { statusPath?: string },
  ): Promise<Record<string, unknown>> {
    const started = await this.requestJson('POST', path, {
      body: payload,
      idempotencyKey: options?.idempotencyKey,
    });
    const taskId = typeof started['id'] === 'string' ? started['id'] : '';
    const wait = options?.wait ?? true;
    if (!wait || taskId.length === 0) {
      return started;
    }
    const result = await this.pollTask(
      options?.statusPath ?? path,
      taskId,
      terminalStatuses,
      options,
    );
    if (
      started['liveViewUrl'] !== undefined &&
      result['liveViewUrl'] === undefined
    ) {
      return { ...result, liveViewUrl: started['liveViewUrl'] };
    }
    return result;
  }

  async scrape(
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    return this.#startAndMaybePoll(
      '/v1/scrape',
      payload,
      STANDARD_TERMINAL_STATUSES,
      options,
    );
  }

  async search(
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    return this.#startAndMaybePoll(
      '/v1/search',
      payload,
      STANDARD_TERMINAL_STATUSES,
      options,
    );
  }

  async crawl(
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    return this.#startAndMaybePoll(
      '/v1/crawl',
      payload,
      STANDARD_TERMINAL_STATUSES,
      options,
    );
  }

  async map(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.requestJson('POST', '/v1/map', { body: payload });
  }

  async interactStart(
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    const normalized =
      payload['direct'] !== undefined
        ? { ...payload, direct: validateDirectActions(payload['direct']) }
        : payload;
    const hasTurn =
      normalized['prompt'] !== undefined ||
      normalized['code'] !== undefined ||
      normalized['direct'] !== undefined;
    return this.#startAndMaybePoll(
      '/v1/interact',
      normalized,
      AGENT_TERMINAL_STATUSES,
      {
        ...options,
        statusPath: hasTurn ? '/v1/interact' : '/v1/scrape',
      },
    );
  }

  async interactContinue(
    taskId: string,
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    const normalized =
      payload['direct'] !== undefined
        ? { ...payload, direct: validateDirectActions(payload['direct']) }
        : payload;
    const started = await this.requestJson('POST', `/v1/interact/${safeId}`, {
      body: normalized,
      idempotencyKey: options?.idempotencyKey,
    });
    if (options?.wait === false) {
      return started;
    }
    return this.pollTask('/v1/interact', safeId, AGENT_TERMINAL_STATUSES, options);
  }

  async interactStatus(
    taskId: string,
    workspaceId?: string,
  ): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    const result = await this.requestJson('GET', `/v1/interact/${safeId}`, {
      query: workspaceId ? { workspaceId } : undefined,
    });
    return { id: safeId, ...result };
  }

  async interactStop(taskId: string): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    return this.requestJson('POST', `/v1/interact/${safeId}/stop`);
  }

  async agent(
    payload: Record<string, unknown>,
    options?: PollOptions,
  ): Promise<Record<string, unknown>> {
    return this.#startAndMaybePoll(
      '/v1/agent',
      payload,
      AGENT_TERMINAL_STATUSES,
      options,
    );
  }

  async agentStatus(
    taskId: string,
    workspaceId?: string,
  ): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    const result = await this.requestJson('GET', `/v1/agent/${safeId}`, {
      query: workspaceId ? { workspaceId } : undefined,
    });
    return { id: safeId, ...result };
  }

  async stopSession(
    taskId: string,
    workspaceId?: string,
  ): Promise<Record<string, unknown>> {
    const safeId = validateTaskId(taskId);
    return this.requestJson('POST', `/v1/sessions/${safeId}/stop`, {
      body: workspaceId ? { workspaceId } : undefined,
    });
  }
}
