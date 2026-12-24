import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { bigCommerceAuth, GET_BASE_URL } from './constants';

const REQUEST_TIMEOUT_MS = 60_000;
const WEBHOOK_CHECK_TIMEOUT_MS = 20_000;

async function fireHttpRequest<T>({
  method,
  path,
  body,
  auth,
  queryParams,
  filter = false,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: {
  method: HttpMethod;
  path: string;
  auth: bigCommerceAuth;
  body?: unknown;
  queryParams?: Record<string, string>;
  filter?: boolean;
  timeoutMs?: number;
}): Promise<T | undefined> {
  const baseUrl = GET_BASE_URL(auth.storeHash);
  const accessToken = auth.accessToken.trim();
  if (accessToken === '' || /[^\x21-\x7e]/.test(accessToken)) {
    throw new Error('The BigCommerce Access Token is empty or holds a space, line break or special character. Copy it again and reconnect.');
  }

  const cleanBody =
    filter && body
      ? Array.isArray(body)
        ? body.map((item) => filterNulls(item))
        : filterNulls(body)
      : body;

  try {
    const res = await httpClient.sendRequest<T>({
      method,
      url: `${baseUrl}${path}`,
      headers: {
        'X-Auth-Token': accessToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      queryParams: queryParams && Object.keys(queryParams).length > 0 ? queryParams : undefined,
      body: cleanBody,
      timeout: timeoutMs,
      redactBodyInErrors: true,
    });
    if (res.status === 204 || isEmptyBody(res.body)) {
      return undefined;
    }
    if (res.status === 207 && isRecord(res.body)) {
      return { ...res.body, partial_failure: partialFailureText(res.body) };
    }
    return res.body;
  } catch (err) {
    throw toBigCommerceError({ err, method, path, timeoutMs });
  }
}

function partialFailureText(body: Record<string, unknown>): string {
  const errors = body['errors'];
  const isErrorObject = isRecord(errors) && typeof errors['title'] === 'string';
  const reasons = [extractVendorMessage(isErrorObject ? errors : { errors }), extractVendorMessage(body['meta'])].filter(
    (text) => text !== ''
  );
  return `BigCommerce saved the record but not all of its values${reasons.length > 0 ? `: ${reasons.join('; ')}` : '.'}`;
}

function isEmptyBody(body: unknown): boolean {
  return body === undefined || body === null || body === '';
}

function toBigCommerceError({
  err,
  method,
  path,
  timeoutMs,
}: {
  err: unknown;
  method: HttpMethod;
  path: string;
  timeoutMs: number;
}): BigCommerceError {
  const operation = `${method} ${path.split('?')[0]}`;
  if (err instanceof HttpError) {
    const status = err.response.status;
    const responseBody = err.response.body;
    const vendorMessage = isMarkup(responseBody)
      ? markupErrorText(status)
      : extractVendorMessage(responseBody);
    const hint = method !== HttpMethod.GET && status >= 500 ? MAY_HAVE_APPLIED : '';
    return new BigCommerceError({
      message: `BigCommerce ${operation} failed with status ${status}${vendorMessage ? `: ${withoutFinalStop(vendorMessage)}` : ''}${hint}`,
      status,
      responseBody,
    });
  }
  const detail = networkErrorText({ err, timeoutMs });
  const mayHaveApplied = method !== HttpMethod.GET && !wasNeverSent(err);
  return new BigCommerceError({
    message: `BigCommerce ${operation} could not be completed: ${withoutFinalStop(detail)}${mayHaveApplied ? MAY_HAVE_APPLIED : ''}`,
    status: 0,
    responseBody: undefined,
  });
}

function markupErrorText(status: number): string {
  if (status === 404) return 'no BigCommerce store answered for this Store Hash. Check the Store Hash in the connection';
  if (status === 401 || status === 403) return 'BigCommerce refused the Access Token, or the token misses a scope';
  if (status === 429 || status >= 500) return 'BigCommerce answered with a web page instead of data. Try again later';
  return 'BigCommerce refused the request and gave no reason. Check the values sent';
}

function networkCauseCode(err: unknown): string {
  const cause = err instanceof Error ? err.cause : undefined;
  return isRecord(cause) && typeof cause['code'] === 'string' ? cause['code'] : '';
}

function wasNeverSent(err: unknown): boolean {
  if (NEVER_SENT_CODES.includes(networkCauseCode(err))) return true;
  const cause = err instanceof Error ? err.cause : undefined;
  if (!isRecord(cause)) return false;
  const attempts = Array.isArray(cause['errors']) && cause['errors'].length > 0 ? cause['errors'] : [cause];
  return attempts.every((attempt) => isRecord(attempt) && attempt['syscall'] === 'connect');
}

function networkErrorText({ err, timeoutMs }: { err: unknown; timeoutMs: number }): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === 'AbortError' || err.name === 'TimeoutError') {
    return `no answer within ${timeoutMs / 1000} seconds`;
  }
  const cause = err.cause;
  if (!isRecord(cause)) return err.message;
  const code = networkCauseCode(err);
  const causeMessage = typeof cause['message'] === 'string' ? cause['message'] : '';
  const reason = causeMessage.includes(code) ? causeMessage : [code, causeMessage].filter((text) => text !== '').join(' ');
  return reason === '' ? err.message : `${err.message} (${reason})`;
}

function withoutFinalStop(text: string): string {
  return text.trim().replace(/\.+$/, '');
}

function isMarkup(body: unknown): boolean {
  return typeof body === 'string' && /^\s*<(?:!doctype|html|head|body|\?xml)/i.test(body);
}

function extractVendorMessage(body: unknown): string {
  const parsed = parseMaybeJson(body);
  if (typeof parsed === 'string') {
    return parsed.slice(0, 500);
  }
  if (Array.isArray(parsed)) {
    return parsed
      .map((item) => extractVendorMessage(item))
      .filter((msg) => msg !== '')
      .join('; ');
  }
  if (isRecord(parsed)) {
    const parts: string[] = [];
    if (typeof parsed['title'] === 'string') parts.push(parsed['title']);
    if (typeof parsed['message'] === 'string') parts.push(parsed['message']);
    const details = parsed['details'];
    if (typeof details === 'string') parts.push(details);
    if (isRecord(details)) {
      for (const [field, value] of Object.entries(details)) {
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        parts.push(field === 'invalid_reason' ? text : `${field}: ${text}`);
      }
    }
    const errors = parsed['errors'];
    if (isRecord(errors)) {
      for (const [field, value] of Object.entries(errors)) {
        parts.push(`${field}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
      }
    } else if (Array.isArray(errors)) {
      parts.push(...errors.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))));
    }
    return parts.join(' - ');
  }
  return '';
}

function parseMaybeJson(body: unknown): unknown {
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildQuery(params: Record<string, string | number | undefined | null>): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text === '') continue;
    query[key] = text;
  }
  return query;
}

function emptyV3List<T>(): V3List<T> {
  return { data: [], meta: {} };
}

function savedProduct<T extends { data: BigCommerceRecord | BigCommerceRecord[] }>(
  response: T | undefined
): (Omit<T, 'data'> & { data: BigCommerceRecord }) | undefined {
  if (response === undefined) return undefined;
  const { data, ...rest } = response;
  return { ...rest, data: Array.isArray(data) ? data[0] ?? {} : data };
}

export const bigCommerceApiService = {
  async createWebhook({
    auth,
    payload,
  }: {
    auth: bigCommerceAuth;
    payload: {
      scope: string;
      destination: string;
      is_active: boolean;
      headers?: Record<string, string>;
    };
  }) {
    const res = await fireHttpRequest<{ data: { id: number } }>({
      auth,
      path: '/v3/hooks',
      method: HttpMethod.POST,
      body: payload,
    });
    if (!res?.data?.id) {
      throw new Error('BigCommerce POST /v3/hooks returned no webhook id.');
    }
    return res.data;
  },
  async updateWebhook({
    auth,
    webhookId,
    payload,
  }: {
    auth: bigCommerceAuth;
    webhookId: string | number;
    payload: { is_active: boolean; destination: string; headers?: Record<string, string> };
  }): Promise<boolean> {
    try {
      await fireHttpRequest<unknown>({
        auth,
        path: `/v3/hooks/${encodeURIComponent(String(webhookId))}`,
        method: HttpMethod.PUT,
        body: payload,
        timeoutMs: WEBHOOK_CHECK_TIMEOUT_MS,
      });
      return true;
    } catch (err) {
      if (err instanceof BigCommerceError && err.status === 404 && !isMarkup(err.responseBody)) {
        return false;
      }
      throw err;
    }
  },
  async findWebhook({
    auth,
    scope,
    destination,
  }: {
    auth: bigCommerceAuth;
    scope: string;
    destination: string;
  }): Promise<string | number | undefined> {
    const res = await fireHttpRequest<V3List<BigCommerceRecord>>({
      auth,
      path: '/v3/hooks',
      method: HttpMethod.GET,
      queryParams: buildQuery({ scope, destination }),
      timeoutMs: WEBHOOK_CHECK_TIMEOUT_MS,
    });
    const id = res?.data?.find((hook) => hook['scope'] === scope && hook['destination'] === destination)?.['id'];
    return typeof id === 'number' || typeof id === 'string' ? id : undefined;
  },
  async deleteWebhook({
    auth,
    webhookId,
  }: {
    auth: bigCommerceAuth;
    webhookId: string | number;
  }): Promise<void> {
    const path = `/v3/hooks/${encodeURIComponent(String(webhookId))}`;
    try {
      await deleteIfPresent({ auth, path });
    } catch (err) {
      if (err instanceof BigCommerceError && err.status === 404) {
        return;
      }
      throw err;
    }
  },
  async createCustomer({
    auth,
    payload,
  }: {
    auth: bigCommerceAuth;
    payload: unknown;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/customers',
        method: HttpMethod.POST,
        body: payload,
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchCustomers({
    auth,
    query,
    timeoutMs,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
    timeoutMs?: number;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        timeoutMs,
        path: '/v3/customers',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchCustomerAddresses({
    auth,
    query,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/customers/addresses',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async createCustomerAddress({
    auth,
    payload,
  }: {
    auth: bigCommerceAuth;
    payload: unknown;
  }) {
    const created = await fireHttpRequest<Partial<V3List<BigCommerceRecord>>>({
      auth,
      path: '/v3/customers/addresses',
      method: HttpMethod.POST,
      body: payload,
      filter: true,
    });
    return { ...created, data: created?.data ?? [] };
  },
  async fetchProducts({
    auth,
    query,
    timeoutMs,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
    timeoutMs?: number;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        timeoutMs,
        path: '/v3/catalog/products',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchVariants({ auth, query }: { auth: bigCommerceAuth; query?: QueryInput }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/catalog/variants',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchProduct({
    auth,
    productId,
  }: {
    auth: bigCommerceAuth;
    productId: string;
  }) {
    return await fireHttpRequest<{ data: BigCommerceRecord }>({
      auth,
      path: `/v3/catalog/products/${encodeURIComponent(productId)}`,
      method: HttpMethod.GET,
    });
  },
  async createProduct({
    auth,
    payload,
  }: {
    auth: bigCommerceAuth;
    payload: unknown;
  }) {
    return savedProduct(
      await fireHttpRequest<{
        data: BigCommerceRecord | BigCommerceRecord[];
        meta?: unknown;
        partial_failure?: string;
      }>({
        auth,
        path: '/v3/catalog/products',
        method: HttpMethod.POST,
        body: payload,
        filter: true,
      })
    );
  },
  async updateProduct({
    auth,
    productId,
    payload,
  }: {
    auth: bigCommerceAuth;
    productId: string | number;
    payload: unknown;
  }) {
    return await fireHttpRequest<{ data: BigCommerceRecord; meta?: unknown }>({
      auth,
      path: `/v3/catalog/products/${encodeURIComponent(String(productId))}`,
      method: HttpMethod.PUT,
      body: payload,
      filter: true,
    });
  },
  async deleteProduct({
    auth,
    productId,
  }: {
    auth: bigCommerceAuth;
    productId: string | number;
  }): Promise<void> {
    await deleteIfPresent({ auth, path: `/v3/catalog/products/${encodeURIComponent(String(productId))}` });
  },
  async fetchBrands({
    auth,
    query,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/catalog/brands',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchCategories({
    auth,
    query,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/catalog/categories',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchOrders({
    auth,
    query,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }): Promise<BigCommerceRecord[]> {
    return (
      (await fireHttpRequest<BigCommerceRecord[]>({
        auth,
        path: '/v2/orders',
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? []
    );
  },
  async fetchOrder({
    auth,
    orderId,
  }: {
    auth: bigCommerceAuth;
    orderId: string | number;
  }) {
    return await fireHttpRequest<BigCommerceRecord>({
      auth,
      path: `/v2/orders/${encodeURIComponent(String(orderId))}`,
      method: HttpMethod.GET,
    });
  },
  async updateOrder({
    auth,
    orderId,
    payload,
  }: {
    auth: bigCommerceAuth;
    orderId: string | number;
    payload: unknown;
  }) {
    return await fireHttpRequest<BigCommerceRecord>({
      auth,
      path: `/v2/orders/${encodeURIComponent(String(orderId))}`,
      method: HttpMethod.PUT,
      body: payload,
    });
  },
  async fetchOrderProducts({
    auth,
    orderId,
    query,
  }: {
    auth: bigCommerceAuth;
    orderId: string | number;
    query?: QueryInput;
  }): Promise<BigCommerceRecord[]> {
    return (
      (await fireHttpRequest<BigCommerceRecord[]>({
        auth,
        path: `/v2/orders/${encodeURIComponent(String(orderId))}/products`,
        method: HttpMethod.GET,
        queryParams: buildQuery(query ?? {}),
      })) ?? []
    );
  },
  async fetchOrderStatuses({ auth }: { auth: bigCommerceAuth }): Promise<BigCommerceRecord[]> {
    return (
      (await fireHttpRequest<BigCommerceRecord[]>({
        auth,
        path: '/v2/order_statuses',
        method: HttpMethod.GET,
      })) ?? []
    );
  },
  async createBlogPost({
    auth,
    payload,
  }: {
    auth: bigCommerceAuth;
    payload: unknown;
  }) {
    return await fireHttpRequest<BigCommerceRecord>({
      auth,
      path: '/v2/blog/posts',
      method: HttpMethod.POST,
      body: payload,
      filter: true,
    });
  },
};

async function deleteIfPresent({ auth, path }: { auth: bigCommerceAuth; path: string }): Promise<void> {
  try {
    await fireHttpRequest<unknown>({ auth, path, method: HttpMethod.DELETE });
  } catch (err) {
    if (err instanceof BigCommerceError && err.status === 404 && !isMarkup(err.responseBody)) {
      return;
    }
    throw err;
  }
}

function filterNulls(obj: unknown): unknown {
  if (obj === null || obj === undefined) return undefined;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(filterNulls);

  return Object.fromEntries(
    Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, filterNulls(v)])
  );
}

export class BigCommerceError extends Error {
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
    this.name = 'BigCommerceError';
    this.status = status;
    this.responseBody = responseBody;
  }
}

const NEVER_SENT_CODES = [
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'UND_ERR_CONNECT_TIMEOUT',
];
const MAY_HAVE_APPLIED = '. The change may still have been applied, check the store before retrying.';

export { buildQuery, extractVendorMessage };

export type BigCommerceRecord = Record<string, unknown>;

export type QueryInput = Record<string, string | number | undefined | null>;

export type V3List<T> = {
  data: T[];
  meta?: {
    pagination?: {
      total?: number;
      count?: number;
      per_page?: number;
      current_page?: number;
      total_pages?: number;
    };
  };
};
