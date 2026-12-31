import { HttpMethod, httpClient } from '@activepieces/pieces-common';

export const BASE_URL = 'https://api.pinterest.com/v5';

export async function makeRequest(
  apiKey: string,
  method: HttpMethod,
  path: string,
  body?: unknown,
  timeout?: number
) {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${BASE_URL}${path}`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body,
      timeout,
    });

    return response.body;
  } catch (error) {
    throw new PinterestRequestError({
      message: describeRequestError({
        error,
        accessToken: apiKey,
        method,
        path,
      }),
      status: readStatus(error),
    });
  }
}

export function isBookmarkRefused(error: unknown): boolean {
  return (
    error instanceof PinterestRequestError &&
    (error.status === 400 || error.status === 404)
  );
}

export function buildPath(
  basePath: string,
  params: Record<string, string | number | undefined>
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.append(key, String(value));
    }
  }
  const query = search.toString();
  return query === '' ? basePath : `${basePath}?${query}`;
}

export function paginatedResult(response: {
  items?: unknown[];
  bookmark?: string | null;
}) {
  const items = response.items ?? [];
  return {
    items,
    count: items.length,
    bookmark: response.bookmark ?? null,
  };
}

export async function fetchAllPages({
  accessToken,
  path,
  maxPages = 2,
  pageSize = 250,
}: {
  accessToken: string;
  path: string;
  maxPages?: number;
  pageSize?: number | null;
}): Promise<{ items: unknown[]; truncated: boolean }> {
  let items: unknown[] = [];
  let bookmark: string | undefined = undefined;
  let truncated = false;

  for (let page = 0; page < maxPages; page++) {
    const query = [
      ...(pageSize === null ? [] : [`page_size=${pageSize}`]),
      ...(isNonEmptyString(bookmark)
        ? [`bookmark=${encodeURIComponent(bookmark)}`]
        : []),
    ];
    const response: unknown = await makeRequest(
      accessToken,
      HttpMethod.GET,
      appendQuery({ path, query })
    );

    if (!isRecord(response)) {
      break;
    }

    const pageItems = response['items'];
    items = Array.isArray(pageItems) ? [...items, ...pageItems] : items;

    const nextBookmark = response['bookmark'];

    if (!isNonEmptyString(nextBookmark) || nextBookmark === bookmark) {
      break;
    }

    bookmark = nextBookmark;
    truncated = page === maxPages - 1;
  }

  return { items: dedupeById(items), truncated };
}

export async function readListPages({
  accessToken,
  path,
  params,
  maxPages,
  deadline = Date.now() + POLL_BUDGET_MS,
}: {
  accessToken: string;
  path: string;
  params?: Record<string, string | undefined>;
  maxPages: number;
  deadline?: number;
}): Promise<{ items: Record<string, unknown>[]; complete: boolean }> {
  const items: Record<string, unknown>[] = [];
  let bookmark: string | undefined = undefined;

  for (let page = 0; page < maxPages; page++) {
    const listPage: ListPage = await readListPage({
      accessToken,
      path: buildPath(path, { ...params, page_size: MAX_PAGE_SIZE, bookmark }),
      deadline,
    });
    items.push(...listPage.items);
    bookmark = listPage.bookmark;
    if (bookmark === undefined) {
      return { items, complete: true };
    }
  }

  return { items, complete: false };
}

export async function readListPage({
  accessToken,
  path,
  deadline,
}: {
  accessToken: string;
  path: string;
  deadline: number;
}): Promise<ListPage> {
  const response = await getBeforeDeadline({ accessToken, path, deadline });
  if (!isRecord(response) || !Array.isArray(response['items'])) {
    throw new Error(
      'Pinterest returned an unexpected response instead of a list'
    );
  }

  const bookmark = response['bookmark'];
  return {
    items: response['items'].filter(isRecord),
    bookmark: isNonEmptyString(bookmark) ? bookmark : undefined,
  };
}

export async function readAccount({
  accessToken,
  deadline,
}: {
  accessToken: string;
  deadline: number;
}): Promise<PinterestAccount> {
  const response = await getBeforeDeadline({
    accessToken,
    path: '/user_account',
    deadline,
  });
  const account = isRecord(response) ? response : {};
  const id = account['id'];
  if (!isNonEmptyString(id)) {
    const reason = readVendorReason({ body: response, accessToken });
    throw new Error(
      `Pinterest did not return the id of the connected account. ${
        reason === undefined ? 'Please try again.' : `Pinterest said: ${reason}`
      }`
    );
  }

  const followerCount = account['follower_count'];
  return {
    id,
    followerCount:
      typeof followerCount === 'number' ? followerCount : undefined,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

async function getBeforeDeadline({
  accessToken,
  path,
  deadline,
}: {
  accessToken: string;
  path: string;
  deadline: number;
}): Promise<unknown> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    throw new Error(
      'Pinterest took too long to return the whole list. Please try again.'
    );
  }

  return makeRequest(
    accessToken,
    HttpMethod.GET,
    path,
    undefined,
    Math.min(remaining, POLL_REQUEST_TIMEOUT_MS)
  );
}

function appendQuery({
  path,
  query,
}: {
  path: string;
  query: string[];
}): string {
  if (query.length === 0) {
    return path;
  }

  const separator = path.includes('?') ? '&' : '?';

  return `${path}${separator}${query.join('&')}`;
}

export function dedupeById<T>(items: T[]): T[] {
  const seenIds = new Set<string>();

  return items.filter((item) => {
    if (!isRecord(item)) {
      return true;
    }

    const id = item['id'];

    if (!isNonEmptyString(id)) {
      return true;
    }

    if (seenIds.has(id)) {
      return false;
    }

    seenIds.add(id);
    return true;
  });
}

function describeRequestError({
  error,
  accessToken,
  method,
  path,
}: {
  error: unknown;
  accessToken: string;
  method: HttpMethod;
  path: string;
}): string {
  const details = isRecord(error) ? error : {};
  const response = isRecord(details['response']) ? details['response'] : {};
  const status = readStatus(error);

  if (status !== undefined) {
    const reason = readVendorReason({ body: response['body'], accessToken });
    if (reason?.includes('write_secret') === true) {
      return `${MISSING_SECRET_SCOPE_TEXT} Pinterest said: ${reason}`;
    }
    const text = describeStatus({ status, reason });
    return mayNeedSecretScope({ status, method, path })
      ? `${text.replace(/[^.!?]$/, '$&.')} ${SECRET_BOARD_HINT}`
      : text;
  }

  const code = details['code'];
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND') {
    return 'Network Error: Unable to connect to Pinterest API. Please check your internet connection and try again.';
  }
  if (code === 'ETIMEDOUT' || details['name'] === 'AbortError') {
    return 'Request Timeout: The request to Pinterest API timed out. Please try again.';
  }

  const message = details['message'];
  return `Unexpected Error: ${
    isNonEmptyString(message)
      ? message
      : 'An unexpected error occurred while processing your request.'
  }`;
}

function readStatus(error: unknown): number | undefined {
  const response = isRecord(error) ? error['response'] : undefined;
  const status = isRecord(response) ? response['status'] : undefined;
  return typeof status === 'number' && status > 0 ? status : undefined;
}

function describeStatus({
  status,
  reason,
}: {
  status: number;
  reason: string | undefined;
}): string {
  if (status === 400) {
    return `Bad Request: ${
      reason ??
      'Invalid request parameters. Please check your input and try again.'
    }`;
  }

  const text = STATUS_TEXTS.get(status);
  if (text === undefined) {
    return `Pinterest API Error (${status}): ${
      reason ??
      'An unexpected error occurred while communicating with Pinterest.'
    }`;
  }

  return reason === undefined ? text : `${text} Pinterest said: ${reason}`;
}

function mayNeedSecretScope({
  status,
  method,
  path,
}: {
  status: number;
  method: HttpMethod;
  path: string;
}): boolean {
  return (
    status === 403 &&
    method !== HttpMethod.GET &&
    !path.includes('/product_tags')
  );
}

function readVendorReason({
  body,
  accessToken,
}: {
  body: unknown;
  accessToken: string;
}): string | undefined {
  if (!isRecord(body) || !isNonEmptyString(body['message'])) {
    return undefined;
  }

  const details = isRecord(body['details']) ? body['details'] : {};
  const refusedTags = Array.isArray(details['product_tags'])
    ? details['product_tags']
        .filter(isRecord)
        .map((tag) => `${tag['pin_id']}: ${tag['error_message']}`)
    : [];
  const reason =
    refusedTags.length === 0
      ? body['message']
      : `${body['message']} (${refusedTags.join(', ')})`;

  return accessToken.length === 0
    ? reason
    : reason.split(accessToken).join('[redacted]');
}

class PinterestRequestError extends Error {
  readonly status: number | undefined;

  constructor({
    message,
    status,
  }: {
    message: string;
    status: number | undefined;
  }) {
    super(message);
    this.status = status;
  }
}

export type ListPage = {
  items: Record<string, unknown>[];
  bookmark: string | undefined;
};

export type PinterestAccount = {
  id: string;
  followerCount: number | undefined;
};

export const POLL_BUDGET_MS = 45_000;
const POLL_REQUEST_TIMEOUT_MS = 15_000;
const MAX_PAGE_SIZE = 250;
const MISSING_SECRET_SCOPE_TEXT =
  "Access Denied: This Pinterest connection can't change secret boards or their Pins. To fix this, add a new Pinterest connection and pick it in this step. Reconnecting this one does not help.";
const SECRET_BOARD_HINT =
  "If this is a secret board or one of its Pins, add a new Pinterest connection and pick it in this step. Older connections can't change secret boards, and reconnecting one does not help.";
const STATUS_TEXTS = new Map([
  [
    401,
    'Authentication Failed: Your Pinterest access token is invalid or expired. Please reconnect your Pinterest account.',
  ],
  [
    403,
    "Access Denied: You don't have permission to access this resource. Please check your Pinterest account permissions.",
  ],
  [
    404,
    'Resource Not Found: The requested Pinterest resource (board, pin, etc.) could not be found. Please verify the resource exists.',
  ],
  [
    429,
    "Rate Limit Exceeded: You've exceeded Pinterest's API rate limits. Please wait a moment and try again.",
  ],
  [
    500,
    "Pinterest Server Error: Pinterest's servers are experiencing issues. Please try again later.",
  ],
  [
    502,
    "Bad Gateway: Pinterest's servers are temporarily unavailable. Please try again later.",
  ],
  [
    503,
    "Service Unavailable: Pinterest's API service is temporarily down. Please try again later.",
  ],
]);
