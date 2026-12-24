import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { bigCommerceAuth, GET_BASE_URL } from './constants';

const REQUEST_TIMEOUT_MS = 60_000;

async function fireHttpRequest<T>({
  method,
  path,
  body,
  auth,
  queryParams,
  filter = false,
}: {
  method: HttpMethod;
  path: string;
  auth: bigCommerceAuth;
  body?: unknown;
  queryParams?: Record<string, string>;
  filter?: boolean;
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
      timeout: REQUEST_TIMEOUT_MS,
    });
    if (res.status === 204 || isEmptyBody(res.body)) {
      return undefined;
    }
    if (res.status === 207 && isRecord(res.body)) {
      return { ...res.body, partial_failure: partialFailureText(res.body) };
    }
    return res.body;
  } catch (err) {
    throw toBigCommerceError({ err, method, path });
  }
}

function partialFailureText(body: Record<string, unknown>): string {
  const reasons = [extractVendorMessage(body), extractVendorMessage(body['meta'])].filter((text) => text !== '');
  return `BigCommerce saved the record but not all of its values${reasons.length > 0 ? `: ${reasons.join('; ')}` : '.'}`;
}

function isEmptyBody(body: unknown): boolean {
  return body === undefined || body === null || body === '';
}

function toBigCommerceError({
  err,
  method,
  path,
}: {
  err: unknown;
  method: HttpMethod;
  path: string;
}): BigCommerceError {
  const operation = `${method} ${path.split('?')[0]}`;
  if (err instanceof HttpError) {
    const status = err.response.status;
    const responseBody = err.response.body;
    const vendorMessage = isMarkup(responseBody)
      ? status === 404
        ? 'no BigCommerce store answered for this Store Hash. Check the Store Hash in the connection'
        : 'BigCommerce answered with a web page instead of data. Try again later'
      : extractVendorMessage(responseBody);
    const hint = method !== HttpMethod.GET && status >= 500 ? MAY_HAVE_APPLIED : '';
    return new BigCommerceError({
      message: `BigCommerce ${operation} failed with status ${status}${vendorMessage ? `: ${withoutFinalStop(vendorMessage)}` : ''}${hint}`,
      status,
      responseBody,
    });
  }
  const detail = networkErrorText(err);
  const mayHaveApplied = method !== HttpMethod.GET;
  return new BigCommerceError({
    message: `BigCommerce ${operation} could not be completed: ${withoutFinalStop(detail)}${mayHaveApplied ? MAY_HAVE_APPLIED : ''}`,
    status: 0,
    responseBody: undefined,
  });
}

function networkErrorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === 'AbortError' || err.name === 'TimeoutError') {
    return `no answer within ${REQUEST_TIMEOUT_MS / 1000} seconds`;
  }
  const cause = err.cause;
  if (!isRecord(cause)) return err.message;
  const code = typeof cause['code'] === 'string' ? cause['code'] : '';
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
    payload: { is_active: boolean };
  }): Promise<boolean> {
    try {
      await fireHttpRequest<unknown>({
        auth,
        path: `/v3/hooks/${encodeURIComponent(String(webhookId))}`,
        method: HttpMethod.PUT,
        body: payload,
      });
      return true;
    } catch (err) {
      if (err instanceof BigCommerceError && err.status === 404 && !isMarkup(err.responseBody)) {
        return false;
      }
      throw err;
    }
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
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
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
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
        path: '/v3/customers/addresses',
        method: HttpMethod.POST,
        body: payload,
        filter: true,
      })) ?? emptyV3List<BigCommerceRecord>()
    );
  },
  async fetchProducts({
    auth,
    query,
  }: {
    auth: bigCommerceAuth;
    query?: QueryInput;
  }) {
    return (
      (await fireHttpRequest<V3List<BigCommerceRecord>>({
        auth,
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
    return await fireHttpRequest<{ data: BigCommerceRecord; meta?: unknown; partial_failure?: string }>({
      auth,
      path: '/v3/catalog/products',
      method: HttpMethod.POST,
      body: payload,
      filter: true,
    });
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
