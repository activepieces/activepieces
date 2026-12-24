import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, DEDUPE_KEY_PROPERTY, InputPropertyMap } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeStoreHash } from '../src/lib/common/constants';
import {
  BigCommerceError,
  bigCommerceApiService,
  buildQuery,
  extractVendorMessage,
} from '../src/lib/common/requests';
import {
  parseCommaList,
  parseIdList,
  parseIsoDate,
  parseYesNo,
  toRfc2822,
  validatePaging,
} from '../src/lib/common/shared-runs';

const auth = { storeHash: 'abc123', accessToken: 'token' };

function runAction({ action, propsValue }: { action: { run: unknown }; propsValue: Record<string, unknown> }): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const runFn = action.run;
  if (typeof runFn !== 'function') {
    throw new Error('action has no run');
  }
  return Promise.resolve(Reflect.apply(runFn, action, [{ ...base, propsValue, auth: { props: auth } }]));
}

function mockResponse({ status, body }: { status: number; body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status, headers: {}, body });
}

function mockHttpError({ status, body }: { status: number; body: unknown }) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockRejectedValue(new HttpError(undefined, { status, responseBody: body }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildQuery', () => {
  it('drops empty values and keeps zero', () => {
    expect(buildQuery({ a: 'x', b: '', c: undefined, d: null, price: 0, name: '  y ' })).toEqual({
      a: 'x',
      price: '0',
      name: 'y',
    });
  });
});

describe('parsers', () => {
  it('parses comma lists', () => {
    expect(parseCommaList({ value: ' 1, 2,,3 ', field: 'tags' })).toEqual(['1', '2', '3']);
    expect(parseCommaList({ value: undefined, field: 'tags' })).toEqual([]);
    expect(parseCommaList({ value: '["news", "sale", 7]', field: 'tags' })).toEqual(['news', 'sale', '7']);
    expect(parseCommaList({ value: '[draft], b', field: 'tags' })).toEqual(['[draft]', 'b']);
  });
  it('parses id lists and rejects non-numeric ids', () => {
    expect(parseIdList({ value: '12, 15', field: 'ids' })).toEqual([12, 15]);
    expect(() => parseIdList({ value: '12,abc', field: 'ids' })).toThrow('ids');
  });
  it('parses yes/no', () => {
    expect(parseYesNo({ value: 'yes', field: 'f' })).toBe(true);
    expect(parseYesNo({ value: 'no', field: 'f' })).toBe(false);
    expect(parseYesNo({ value: undefined, field: 'f' })).toBeUndefined();
    expect(() => parseYesNo({ value: 'true', field: 'f' })).toThrow();
  });
  it('accepts ISO dates and rejects others', () => {
    expect(parseIsoDate({ value: '2026-01-31T15:00:00Z', field: 'd' })).toBe('2026-01-31T15:00:00Z');
    expect(parseIsoDate({ value: '2026-01-31', field: 'd' })).toBe('2026-01-31');
    expect(() => parseIsoDate({ value: 'Jan 31 2026', field: 'd' })).toThrow();
  });
  it('validates paging', () => {
    expect(validatePaging({ limit: 250, page: 2 })).toEqual({ limit: 250, page: 2 });
    expect(validatePaging({ limit: undefined, page: undefined })).toEqual({});
    expect(() => validatePaging({ limit: 251, page: undefined })).toThrow();
    expect(() => validatePaging({ limit: undefined, page: 0 })).toThrow();
  });
});

describe('toRfc2822', () => {
  it('converts ISO dates to the RFC 2822 form v2 blog posts accept', () => {
    expect(toRfc2822({ value: '2026-11-20T10:00:00Z', field: 'd' })).toBe('Fri, 20 Nov 2026 10:00:00 +0000');
    expect(toRfc2822({ value: '2026-11-20T12:00:00+02:00', field: 'd' })).toBe('Fri, 20 Nov 2026 10:00:00 +0000');
    expect(toRfc2822({ value: undefined, field: 'd' })).toBeUndefined();
  });
  it('rejects unparseable dates', () => {
    expect(() => toRfc2822({ value: 'not a date', field: 'Published Date' })).toThrow('Published Date is not a valid date');
  });
});

describe('normalizeStoreHash', () => {
  it('accepts a hash, an API path and a control panel URL', () => {
    expect(normalizeStoreHash(' abcd1234 ')).toBe('abcd1234');
    expect(normalizeStoreHash('https://api.bigcommerce.com/stores/abcd1234/v3/')).toBe('abcd1234');
    expect(normalizeStoreHash('https://store-abcd1234.mybigcommerce.com/manage')).toBe('abcd1234');
  });
  it('rejects hashes that could change the host or path', () => {
    expect(() => normalizeStoreHash('abc/../x')).toThrow();
    expect(() => normalizeStoreHash('evil.io')).toThrow();
  });
});

describe('fireHttpRequest via service', () => {
  it('returns [] when list orders gets a 204', async () => {
    const spy = mockResponse({ status: 204, body: '' });
    const result = await bigCommerceApiService.fetchOrders({ auth, query: { status_id: 0, limit: 5 } });
    expect(result).toEqual([]);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://api.bigcommerce.com/stores/abc123/v2/orders',
      queryParams: { status_id: '0', limit: '5' },
    });
  });

  it('sends customer_id:in for address search', async () => {
    const spy = mockResponse({ status: 200, body: { data: [], meta: {} } });
    await bigCommerceApiService.fetchCustomerAddresses({ auth, query: { 'customer_id:in': '7,8' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ 'customer_id:in': '7,8' });
  });

  it('maps HTTP errors to status and vendor detail', async () => {
    mockHttpError({
      status: 422,
      body: { status: 422, title: 'The request payload is invalid', errors: { email: 'already in use' } },
    });
    const error = await bigCommerceApiService
      .createCustomer({ auth, payload: [] })
      .catch((err: unknown) => err);
    expect(error).toBeInstanceOf(BigCommerceError);
    if (error instanceof BigCommerceError) {
      expect(error.status).toBe(422);
      expect(error.message).toContain('422');
      expect(error.message).toContain('email: already in use');
      expect(error).not.toHaveProperty('body');
    }
  });

  it('tolerates 404 when deleting a webhook', async () => {
    mockHttpError({ status: 404, body: { title: 'Not found' } });
    await expect(bigCommerceApiService.deleteWebhook({ auth, webhookId: 5 })).resolves.toBeUndefined();
  });

  it('rethrows other webhook delete errors', async () => {
    mockHttpError({ status: 500, body: 'boom' });
    await expect(bigCommerceApiService.deleteWebhook({ auth, webhookId: 5 })).rejects.toThrow('500');
  });
});

describe('extractVendorMessage', () => {
  it('reads v2 array errors', () => {
    expect(extractVendorMessage([{ status: 400, message: 'bad status_id' }])).toBe('bad status_id');
  });
});

describe('qa: action and webhook behaviour', () => {
  function memoryStore({ failPut }: { failPut: boolean }) {
    const failingKey = 'k';
    const data = new Map<string, unknown>();
    return {
      data,
      store: {
        put: async (key: string, value: unknown) => {
          if (failPut && key === failingKey) throw new Error('store down');
          data.set(key, value);
          return value;
        },
        get: async (key: string) => (data.has(key) ? data.get(key) : null),
        delete: async (key: string) => {
          data.delete(key);
        },
      },
    };
  }

  it('findOrCreateCustomer looks up by email only and returns found:true', async () => {
    const { findOrCreateCustomer } = await import('../src/lib/actions/find-or-create-customer');
    const spy = mockResponse({ status: 200, body: { data: [{ id: 9, email: 'a@b.co' }], meta: {} } });
    const result = await runAction({ action: findOrCreateCustomer, propsValue: { email: ' a@b.co ', first_name: 'A', last_name: 'B', phone: '+1999' } });
    expect(result).toEqual({ found: true, data: [{ id: 9, email: 'a@b.co' }] });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].queryParams).toEqual({ 'email:in': 'a@b.co' });
  });

  it('searchCustomer sends name:like', async () => {
    const { searchCustomer } = await import('../src/lib/actions/search-customer');
    const spy = mockResponse({ status: 200, body: { data: [], meta: {} } });
    await runAction({ action: searchCustomer, propsValue: { name: 'Jo' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ 'name:like': 'Jo' });
  });

  it('enableWebhook deletes the created hook when store.put fails', async () => {
    const { enableWebhook } = await import('../src/lib/common/shared-runs');
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { data: { id: 77 } } })
      .mockResolvedValueOnce({ status: 204, headers: {}, body: '' });
    const { store } = memoryStore({ failPut: true });
    await expect(
      enableWebhook({ auth, scope: 'store/order/created', webhookUrl: 'https://x', store, cacheKey: 'k' })
    ).rejects.toThrow('store down');
    expect(spy.mock.calls[1][0]).toMatchObject({ method: HttpMethod.DELETE, url: expect.stringContaining('/v3/hooks/77') });
  });

  it('disableWebhook keeps the stored id when delete fails with 500', async () => {
    const { disableWebhook } = await import('../src/lib/common/shared-runs');
    mockHttpError({ status: 500, body: 'boom' });
    const { store, data } = memoryStore({ failPut: false });
    data.set('k', 77);
    await expect(disableWebhook({ auth, store, cacheKey: 'k' })).rejects.toThrow();
    expect(data.get('k')).toBe(77);
  });

  it('disableWebhook clears the stored id on 404', async () => {
    const { disableWebhook } = await import('../src/lib/common/shared-runs');
    mockHttpError({ status: 404, body: { title: 'gone' } });
    const { store, data } = memoryStore({ failPut: false });
    data.set('k', 77);
    await disableWebhook({ auth, store, cacheKey: 'k' });
    expect(data.has('k')).toBe(false);
  });

  it('find-or-create address refuses to create past the scan cap', async () => {
    const { runFindOrCreateCustomerAddress } = await import('../src/lib/common/shared-runs');
    const spy = mockResponse({ status: 200, body: { data: [], meta: { pagination: { total_pages: 25 } } } });
    const address = { first_name: 'a', last_name: 'b', address1: '1 St', city: 'X', state_or_province: 'Y', postal_code: '1', country_code: 'US' };
    await expect(runFindOrCreateCustomerAddress({ auth, customerId: 3, address })).rejects.toThrow('No address was created');
    expect(spy).toHaveBeenCalledTimes(20);
    expect(spy.mock.calls.every((c) => c[0].method === HttpMethod.GET)).toBe(true);
  });

  it('find-or-create address matches case-insensitively on page 2', async () => {
    const { runFindOrCreateCustomerAddress } = await import('../src/lib/common/shared-runs');
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { data: [{ id: 1, address1: 'other', city: 'x', postal_code: '1' }], meta: { pagination: { total_pages: 2 } } } })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { data: [{ id: 2, first_name: 'A', last_name: 'B', address1: '1 st', address2: '', city: 'x', postal_code: '1', country_code: 'us' }], meta: { pagination: { total_pages: 2 } } } });
    const address = { first_name: 'a', last_name: 'b', address1: '1 St', city: 'X', state_or_province: 'Y', postal_code: '1', country_code: 'US' };
    const result = await runFindOrCreateCustomerAddress({ auth, customerId: 3, address });
    expect(result).toMatchObject({ found: true, data: { id: 2 } });
    expect(spy.mock.calls[1][0].queryParams).toMatchObject({ 'customer_id:in': '3', page: '2', limit: '250' });
  });

  it('deleteAProduct returns deleted:true on 204', async () => {
    const { deleteAProduct } = await import('../src/lib/actions/delete-a-product');
    mockResponse({ status: 204, body: '' });
    const result = await runAction({ action: deleteAProduct, propsValue: { productId: ' 42 ' } });
    expect(result).toEqual({ deleted: true, id: '42' });
  });
});

describe('piece registration', () => {
  it('registers every action with the expected audience', async () => {
    const { bigcommerce } = await import('../src/index');
    const expected: Record<string, string> = {
      createCustomer: 'both',
      createAProduct: 'both',
      updateAProduct: 'both',
      deleteAProduct: 'both',
      getOrder: 'both',
      listOrders: 'both',
      listCategories: 'both',
      searchCustomer: 'both',
      searchProduct: 'both',
      findOrCreateCustomer: 'both',
      findOrCreateProduct: 'both',
      getCustomer: 'both',
      getProduct: 'both',
      listBrands: 'both',
      listOrderStatuses: 'both',
      listOrderProducts: 'both',
      updateOrderStatus: 'both',
      createBlogPost: 'human',
      createCustomerAddress: 'human',
      searchCustomerAddress: 'human',
      findOrCreateCustomersAddress: 'human',
      createBlogPostAi: 'ai',
      createCustomerAddressAi: 'ai',
      searchCustomerAddressAi: 'ai',
      findOrCreateCustomersAddressAi: 'ai',
    };
    const actions = bigcommerce.actions();
    for (const [name, audience] of Object.entries(expected)) {
      expect(actions[name]?.audience, name).toBe(audience);
    }
    expect(actions['custom_api_call']).toBeDefined();
    expect(Object.keys(actions)).toHaveLength(Object.keys(expected).length + 1);
  });

  it('registers all 11 triggers', async () => {
    const { bigcommerce } = await import('../src/index');
    expect(Object.keys(bigcommerce.triggers()).sort()).toEqual(
      [
        'abandonedCart',
        'cartCreated',
        'customerAddressCreated',
        'customerAddressUpdated',
        'customerCreated',
        'customerUpdated',
        'orderCreated',
        'orderUpdated',
        'orderStatusUpdated',
        'productCreated',
        'shipmentCreated',
      ].sort()
    );
  });
});

describe('request shape of new and changed actions', () => {
  const base = 'https://api.bigcommerce.com/stores/abc123';

  it('updateOrderStatus PUTs status_id to /v2/orders/{id}', async () => {
    const { updateOrderStatus } = await import('../src/lib/actions/update-order-status');
    const spy = mockResponse({ status: 200, body: { id: 5, status_id: 2 } });
    await runAction({ action: updateOrderStatus, propsValue: { order_id: '5', status_id: '2' } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.PUT,
      url: `${base}/v2/orders/5`,
      body: { status_id: 2 },
    });
  });

  it('createBlogPostAi POSTs RFC 2822 date and comma tags', async () => {
    const { createBlogPostAi } = await import('../src/lib/actions/create-blog-post-ai');
    const spy = mockResponse({ status: 201, body: { id: 1 } });
    await runAction({
      action: createBlogPostAi,
      propsValue: {
        title: 'T',
        body: '<p>b</p>',
        is_published: 'no',
        published_date: '2026-11-20T10:00:00Z',
        tags: 'news, sale,',
      },
    });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: `${base}/v2/blog/posts`,
      body: {
        title: 'T',
        body: '<p>b</p>',
        is_published: false,
        published_date: 'Fri, 20 Nov 2026 10:00:00 +0000',
        tags: ['news', 'sale'],
      },
    });
  });

  it('createCustomerAddressAi POSTs an address array with numeric customer_id', async () => {
    const { createCustomerAddressAi } = await import('../src/lib/actions/create-customer-address-ai');
    const spy = mockResponse({ status: 200, body: { data: [{ id: 3 }], meta: {} } });
    await runAction({
      action: createCustomerAddressAi,
      propsValue: {
        customer_id: '12',
        first_name: 'Jane',
        last_name: 'Doe',
        address1: '1 Main St',
        city: 'Austin',
        state_or_province: 'Texas',
        postal_code: '78701',
        country_code: 'US',
      },
    });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: `${base}/v3/customers/addresses`,
      body: [
        {
          customer_id: 12,
          first_name: 'Jane',
          last_name: 'Doe',
          address1: '1 Main St',
          city: 'Austin',
          state_or_province: 'Texas',
          postal_code: '78701',
          country_code: 'US',
        },
      ],
    });
  });

  it('createCustomerAddressAi rejects a non-numeric customer_id before any request', async () => {
    const { createCustomerAddressAi } = await import('../src/lib/actions/create-customer-address-ai');
    const spy = mockResponse({ status: 200, body: { data: [] } });
    await expect(
      runAction({ action: createCustomerAddressAi, propsValue: { customer_id: 'abc' } })
    ).rejects.toThrow('customer_id');
    expect(spy).not.toHaveBeenCalled();
  });

  it('searchCustomerAddressAi GETs with customer_id:in and paging', async () => {
    const { searchCustomerAddressAi } = await import('../src/lib/actions/search-customer-address-ai');
    const spy = mockResponse({ status: 200, body: { data: [], meta: {} } });
    await runAction({ action: searchCustomerAddressAi, propsValue: { customer_ids: '7, 8', limit: 10, page: 2 } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: `${base}/v3/customers/addresses`,
      queryParams: { 'customer_id:in': '7,8', limit: '10', page: '2' },
    });
  });

  it('getProduct GETs /v3/catalog/products/{id} and returns data', async () => {
    const { getProduct } = await import('../src/lib/actions/get-product');
    const spy = mockResponse({ status: 200, body: { data: { id: 42, name: 'P' } } });
    const result = await runAction({ action: getProduct, propsValue: { product_id: '42' } });
    expect(spy.mock.calls[0][0]).toMatchObject({ method: HttpMethod.GET, url: `${base}/v3/catalog/products/42` });
    expect(result).toEqual({ id: 42, name: 'P' });
  });

  it('getCustomer GETs /v3/customers with id:in and fails when empty', async () => {
    const { getCustomer } = await import('../src/lib/actions/get-customer');
    const spy = mockResponse({ status: 200, body: { data: [{ id: 9 }], meta: {} } });
    const result = await runAction({ action: getCustomer, propsValue: { customer_id: '9' } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: `${base}/v3/customers`,
      queryParams: { 'id:in': '9' },
    });
    expect(result).toEqual({ id: 9 });
    spy.mockResolvedValue({ status: 200, headers: {}, body: { data: [], meta: {} } });
    await expect(runAction({ action: getCustomer, propsValue: { customer_id: '9' } })).rejects.toThrow('not found');
  });

  it('listOrderProducts GETs /v2/orders/{id}/products and returns [] on 204', async () => {
    const { listOrderProducts } = await import('../src/lib/actions/list-order-products');
    const spy = mockResponse({ status: 204, body: '' });
    const result = await runAction({ action: listOrderProducts, propsValue: { order_id: '5', limit: 250 } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: `${base}/v2/orders/5/products`,
      queryParams: { limit: '250' },
    });
    expect(result).toEqual([]);
  });

  it('listBrands GETs /v3/catalog/brands with name filter', async () => {
    const { listBrands } = await import('../src/lib/actions/list-brands');
    const spy = mockResponse({ status: 200, body: { data: [], meta: {} } });
    await runAction({ action: listBrands, propsValue: { name: 'Acme' } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: `${base}/v3/catalog/brands`,
      queryParams: { name: 'Acme' },
    });
  });

  it('listOrderStatuses GETs /v2/order_statuses', async () => {
    const { listOrderStatuses } = await import('../src/lib/actions/list-order-statuses');
    const spy = mockResponse({ status: 200, body: [{ id: 2, name: 'Shipped' }] });
    const result = await runAction({ action: listOrderStatuses, propsValue: {} });
    expect(spy.mock.calls[0][0]).toMatchObject({ method: HttpMethod.GET, url: `${base}/v2/order_statuses` });
    expect(result).toEqual([{ id: 2, name: 'Shipped' }]);
  });
});

describe('fields seen on a live store', () => {
  it('declares every order, blog post and customer field BigCommerce returned', async () => {
    const schemas = await import('../src/lib/common/schemas');
    const keys = (fields: { key: string }[] | undefined) => (fields ?? []).map((field) => field.key);
    expect(keys(schemas.orderOutputSchema.fields)).toEqual(expect.arrayContaining(['consignments', 'fees', 'credit_card_type']));
    expect(keys(schemas.blogPostOutputSchema.fields)).toEqual(expect.arrayContaining(['preview_code', 'tags_as_string']));
    const [customers, meta] = schemas.customerListOutputSchema.fields;
    expect(keys(customers.listItems)).toContain('store_credit_amounts');
    expect(keys(meta.children)).toEqual(['pagination', 'cursor_pagination']);
    expect(keys(meta.children?.[0].children)).toContain('too_many');
  });
});

describe('customer address trigger schema', () => {
  it('exposes data.address.customer_id and labels data.id as the address id', async () => {
    const { customerAddressEventOutputSchema } = await import('../src/lib/common/schemas');
    const data = customerAddressEventOutputSchema.fields.find((f) => f.key === 'data');
    const address = data?.children?.find((f) => f.key === 'address');
    expect(address?.children?.map((f) => f.key)).toEqual(['customer_id']);
    expect(data?.children?.find((f) => f.key === 'id')?.label).toBe('Address ID');
    const { customerAddressCreated } = await import('../src/lib/triggers/customer-address-created');
    const { customerAddressUpdated } = await import('../src/lib/triggers/customer-address-updated');
    expect(customerAddressCreated.outputSchema).toBe(customerAddressEventOutputSchema);
    expect(customerAddressUpdated.outputSchema).toBe(customerAddressEventOutputSchema);
  });
});

describe('dedupeWebhookEvent', () => {
  function seenStore() {
    const data = new Map<string, unknown>();
    const store = {
      put: async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      },
      get: async (key: string) => (data.has(key) ? data.get(key) : null),
      delete: async (key: string) => {
        data.delete(key);
      },
    };
    return { data, store };
  }
  const t0 = 1_800_000_000_000;

  const event = ({ id, createdAt = 1 }: { id: number; createdAt?: number }) => ({
    hash: 'h1',
    scope: 'store/order/updated',
    created_at: createdAt,
    data: { type: 'order', id },
  });
  const publicPart = (events: unknown[]) =>
    events.map((item) => Object.fromEntries(Object.entries(Object(item)).filter(([key]) => key !== DEDUPE_KEY_PROPERTY)));

  it('drops a repeated delivery up to the last BigCommerce retry after 48 hours', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    const body = event({ id: 1 });
    expect(publicPart(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 }))).toEqual([body]);
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 + 60_000 })).toEqual([]);
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 + 48 * 60 * 60 * 1000 })).toEqual([]);
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 + 50 * 60 * 60 * 1000 })).toHaveLength(1);
  });

  it('keeps two changes that share a hash but differ in record or time', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    for (const body of [event({ id: 1 }), event({ id: 2 }), event({ id: 1, createdAt: 2 })]) {
      expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 })).toHaveLength(1);
    }
  });

  it('gives simultaneous copies one platform dedupe key', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    const body = event({ id: 1 });
    const copies = await Promise.all([1, 2].map(() => dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 })));
    const keys = copies.flat().map((item) => Object(item)[DEDUPE_KEY_PROPERTY]);
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toMatch(/^bigcommerce:/);
  });

  it('remembers the first of 3000 events of one burst', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    for (let id = 1; id <= 3000; id++) {
      await dedupeWebhookEvent({ store, storeKey: 'k', body: event({ id }), now: t0, settleMs: 0 });
    }
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body: event({ id: 1 }), now: t0 + 60_000 })).toEqual([]);
  });

  it('emits and stores nothing when hash is missing', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    const body = { data: { id: 1 } };
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 })).toEqual([body]);
    expect(await dedupeWebhookEvent({ store, storeKey: 'k', body, now: t0 })).toEqual([body]);
    expect(data.size).toBe(0);
  });

  it('every trigger drops a duplicate, refuses a wrong secret and renews daily', async () => {
    const { bigcommerce } = await import('../src/index');
    const triggers = Object.values(bigcommerce.triggers());
    expect(triggers).toHaveLength(11);
    for (const trigger of triggers) {
      const { store, data } = seenStore();
      const spy = mockResponse({ status: 200, body: { data: { id: 77 } } });
      const context = { store, webhookUrl: 'https://hook.test/1', auth: { props: auth } };
      await Reflect.apply(trigger.onEnable, trigger, [context]);
      const sent = Object(spy.mock.calls[0][0].body);
      expect(sent, trigger.name).toMatchObject({ destination: 'https://hook.test/1', is_active: true });
      const body = { ...event({ id: 5 }), scope: sent.scope };
      const deliver = (headers: Record<string, string>) =>
        Reflect.apply(trigger.run, trigger, [{ ...context, payload: { body, headers } }]);
      expect(await deliver({}), trigger.name).toEqual([]);
      expect(await deliver({ 'x-activepieces-secret': 'wrong' }), trigger.name).toEqual([]);
      expect(await deliver(sent.headers), trigger.name).toHaveLength(1);
      expect(await deliver(sent.headers), trigger.name).toEqual([]);
      expect(trigger.renewConfiguration, trigger.name).toMatchObject({ strategy: 'CRON' });
      await Reflect.apply(trigger.onRenew, trigger, [context]);
      expect(spy.mock.calls.at(-1)?.[0], trigger.name).toMatchObject({
        method: HttpMethod.PUT,
        url: expect.stringContaining('/v3/hooks/77'),
        body: { is_active: true, destination: 'https://hook.test/1', headers: sent.headers },
      });
      await Reflect.apply(trigger.onDisable, trigger, [context]);
      expect(spy.mock.calls.at(-1)?.[0], trigger.name).toMatchObject({ method: HttpMethod.DELETE });
      expect([...data.keys()].filter((key) => !key.includes('seen')), trigger.name).toEqual([expect.stringMatching(/-secret$/)]);
      vi.restoreAllMocks();
    }
  });

  it('accepts deliveries of a flow enabled before the secret existed', async () => {
    const { receiveWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    data.set('c', 77);
    const payload = { body: event({ id: 1 }), headers: {} };
    expect(await receiveWebhookEvent({ auth, store, cacheKey: 'c', storeKey: 'k', payload })).toHaveLength(1);
  });

  it('renewal registers a new webhook when BigCommerce no longer has the old one', async () => {
    const { renewWebhook } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    data.set('k', 77);
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async ({ method }) => {
      if (method === HttpMethod.POST) return { status: 200, headers: {}, body: { data: { id: 78 } } };
      throw new HttpError(undefined, { status: 404, responseBody: { title: 'Not found' } });
    });
    await renewWebhook({ auth, scope: 's', webhookUrl: 'https://x', store, cacheKey: 'k' });
    expect(data.get('k')).toBe(78);
    expect(spy.mock.calls.map(([request]) => request.method)).toEqual([HttpMethod.PUT, HttpMethod.DELETE, HttpMethod.POST]);
  });

  it('a failed renewal keeps the stored webhook and an unregistered flow stays unregistered', async () => {
    const { renewWebhook } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    const args = { auth, scope: 's', webhookUrl: 'https://x', store, cacheKey: 'k' };
    const spy = mockHttpError({ status: 500, body: { title: 'down' } });
    await renewWebhook(args);
    expect(spy).not.toHaveBeenCalled();
    data.set('k', 77);
    await expect(renewWebhook(args)).rejects.toThrow('down');
    mockHttpError({ status: 404, body: '<html>404</html>' });
    await expect(renewWebhook(args)).rejects.toThrow('Store Hash');
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async ({ method }) => {
      throw new HttpError(undefined, { status: method === HttpMethod.POST ? 500 : 404, responseBody: { title: 'gone' } });
    });
    await expect(renewWebhook(args)).rejects.toThrow('gone');
    expect(data.get('k')).toBe(77);
  });

  it('a republish keeps the webhook, and off and on keeps the secret', async () => {
    const { disableWebhook, enableWebhook } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    const args = { auth, scope: 's', webhookUrl: 'https://x', store, cacheKey: 'k' };
    const spy = mockResponse({ status: 200, body: { data: { id: 77 } } });
    await enableWebhook(args);
    const secret = data.get('k-secret');
    spy.mockClear();
    await disableWebhook({ ...args, isRepublish: true });
    await enableWebhook({ ...args, webhookUrl: 'https://moved', isRepublish: true });
    expect(spy.mock.calls.map(([request]) => [request.method, request.body])).toEqual([
      [HttpMethod.PUT, { is_active: true, destination: 'https://moved', headers: { 'x-activepieces-secret': secret } }],
    ]);
    expect(spy.mock.calls[0][0].timeout).toBe(20_000);
    await disableWebhook(args);
    await enableWebhook(args);
    expect(data.get('k-secret')).toBe(secret);
    expect(spy.mock.calls.at(-1)?.[0]).toMatchObject({ method: HttpMethod.POST, redactBodyInErrors: true });
  });

  it('takes over a webhook whose creation answer was lost', async () => {
    const { enableWebhook } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    const hooks = [{ id: 1, scope: 'other', destination: 'https://x' }, { id: 80, scope: 's', destination: 'https://x' }];
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async ({ method }) => {
      if (method === HttpMethod.POST) throw new HttpError(undefined, { status: 422, responseBody: { title: 'exists' } });
      return { status: 200, headers: {}, body: { data: method === HttpMethod.GET ? hooks : hooks[1] } };
    });
    await enableWebhook({ auth, scope: 's', webhookUrl: 'https://x', store, cacheKey: 'k' });
    expect(data.get('k')).toBe(80);
    expect(spy.mock.calls.at(-1)?.[0]).toMatchObject({
      method: HttpMethod.PUT,
      url: expect.stringContaining('/v3/hooks/80'),
      body: { is_active: true, destination: 'https://x', headers: { 'x-activepieces-secret': data.get('k-secret') } },
    });
    hooks.pop();
    await expect(
      enableWebhook({ auth, scope: 's', webhookUrl: 'https://x', store: seenStore().store, cacheKey: 'k' })
    ).rejects.toThrow('exists');
  });

  it('ignores events of a store the connection no longer points to', async () => {
    const { receiveWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    const deliver = (producer: string) =>
      receiveWebhookEvent({ auth, store, cacheKey: 'c', storeKey: 'k', payload: { body: { ...event({ id: 1 }), producer } } });
    expect(await deliver('stores/other9')).toEqual([]);
    expect(await deliver('stores/ABC123')).toHaveLength(1);
  });

  it('still starts the flow when the check after marking an event fails', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    let reads = 0;
    const flaky = { ...store, get: async (key: string) => {
      if (++reads === 2) throw new Error('store down');
      return store.get(key);
    } };
    expect(await dedupeWebhookEvent({ store: flaky, storeKey: 'k', body: event({ id: 1 }), now: t0, settleMs: 0 })).toHaveLength(1);
    expect(reads).toBe(2);
    const refusing = { ...store, put: async () => { throw new Error('store down'); } };
    expect(await dedupeWebhookEvent({ store: refusing, storeKey: 'k', body: event({ id: 2 }), now: t0, settleMs: 0 })).toHaveLength(1);
  });

  it('remembers both of two events written to one slot at once', async () => {
    const { dedupeWebhookEvent } = await import('../src/lib/common/shared-runs');
    const { data, store } = seenStore();
    const oneSlot = {
      ...store,
      get: async () => {
        const value = await store.get('slot');
        await new Promise((resolve) => setTimeout(resolve, 5));
        return value;
      },
      put: (_key: string, value: unknown) => store.put('slot', value),
    };
    await Promise.all([1, 2].map((id) => dedupeWebhookEvent({ store: oneSlot, storeKey: 'k', body: event({ id }), now: t0 })));
    expect(data.get('slot')).toHaveLength(2);
  });

  it('enabling removes the webhook a failed turn-off left behind', async () => {
    const { enableWebhook } = await import('../src/lib/common/shared-runs');
    const { store, data } = seenStore();
    data.set('k', 70);
    const spy = mockResponse({ status: 200, body: { data: { id: 71 } } });
    await enableWebhook({ auth, scope: 's', webhookUrl: 'https://x', store, cacheKey: 'k' });
    expect(spy.mock.calls[0][0]).toMatchObject({ method: HttpMethod.DELETE, url: expect.stringContaining('/v3/hooks/70') });
    expect(data.get('k')).toBe(71);
  });

  it('keeps the store error and names the webhook when the cleanup fails too', async () => {
    const { enableWebhook } = await import('../src/lib/common/shared-runs');
    const { store } = seenStore();
    const failing = { ...store, put: async (key: string, value: unknown) => {
      if (key === 'k') throw new Error('store down');
      return store.put(key, value);
    } };
    vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { data: { id: 77 } } })
      .mockRejectedValueOnce(new HttpError(undefined, { status: 500, responseBody: 'boom' }));
    await expect(
      enableWebhook({ auth, scope: 's', webhookUrl: 'https://x', store: failing, cacheKey: 'k' })
    ).rejects.toThrow(/store down.*webhook 77/);
  });
});

describe('inputs that must not widen a request', () => {
  const address = {
    first_name: 'Ann', last_name: 'Lee', address1: '1 Main St', address2: 'Apt 2', city: 'São Paulo',
    state_or_province: 'SP', postal_code: '01', country_code: 'BR',
  };
  const list = ({ data, totalPages = 1 }: { data: unknown[]; totalPages?: number }) => ({ status: 200, headers: {}, body: { data, meta: { pagination: { total_pages: totalPages } } } });

  it('find or create refuses a blank email or product name before any request', async () => {
    const { findOrCreateCustomer } = await import('../src/lib/actions/find-or-create-customer');
    const { findOrCreateProduct } = await import('../src/lib/actions/find-or-create-product');
    const spy = mockResponse({ status: 200, body: { data: [{ id: 1 }] } });
    for (const blank of ['', '  ']) {
      await expect(runAction({ action: findOrCreateCustomer, propsValue: { email: blank, first_name: 'a', last_name: 'b' } })).rejects.toThrow('Email is empty');
      await expect(runAction({ action: findOrCreateProduct, propsValue: { name: blank, type: 'physical', weight: 1, price: 1 } })).rejects.toThrow('Product Name is empty');
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('single-record steps refuse a blank id and trim a padded one', async () => {
    const { getOrder } = await import('../src/lib/actions/get-order');
    const { updateAProduct } = await import('../src/lib/actions/update-a-product');
    const { deleteAProduct } = await import('../src/lib/actions/delete-a-product');
    const spy = mockResponse({ status: 200, body: { id: 42 } });
    const steps = [
      { action: getOrder, prop: 'orderId', url: '/v2/orders/42' },
      { action: updateAProduct, prop: 'productId', url: '/v3/catalog/products/42' },
      { action: deleteAProduct, prop: 'productId', url: '/v3/catalog/products/42' },
    ];
    for (const { action, prop } of steps) {
      await expect(runAction({ action, propsValue: { [prop]: ' ' } })).rejects.toThrow('positive whole number');
    }
    expect(spy).not.toHaveBeenCalled();
    for (const { action, prop, url } of steps) {
      await runAction({ action, propsValue: { [prop]: ' 42\n' } });
      expect(spy.mock.calls.at(-1)?.[0].url.endsWith(url)).toBe(true);
    }
  });

  it('a customer list of separators only is refused', () => {
    expect(() => parseIdList({ value: ',', field: 'customer_ids' })).toThrow('customer_ids holds no ID');
    expect(parseIdList({ value: '', field: 'customer_ids' })).toEqual([]);
  });

  it('a different unit is a different address, whatever the Unicode form', async () => {
    const { runFindOrCreateCustomerAddress } = await import('../src/lib/common/shared-runs');
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(list({ data: [{ ...address, id: 1, address2: 'Apt 1' }] }))
      .mockResolvedValueOnce(list({ data: [{ ...address, id: 2 }] }))
      .mockResolvedValueOnce(list({ data: [{ ...address, id: 2, city: address.city.normalize('NFD') }] }));
    expect(await runFindOrCreateCustomerAddress({ auth, customerId: 3, address })).toMatchObject({ found: false, data: [{ id: 2 }] });
    expect(await runFindOrCreateCustomerAddress({ auth, customerId: 3, address })).toMatchObject({ found: true, data: { id: 2 } });
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('an address BigCommerce leaves out as a duplicate is looked up and returned', async () => {
    const { runCreateCustomerAddress, runFindOrCreateCustomerAddress } = await import('../src/lib/common/shared-runs');
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(list({ data: [] }))
      .mockResolvedValueOnce(list({ data: [{ ...address, id: 9 }] }));
    expect(await runCreateCustomerAddress({ auth, customerId: 3, address })).toMatchObject({ already_existed: true, data: [{ id: 9 }] });
    spy.mockResolvedValueOnce(list({ data: [] })).mockResolvedValueOnce(list({ data: [] })).mockResolvedValueOnce(list({ data: [{ ...address, id: 9 }] }));
    expect(await runFindOrCreateCustomerAddress({ auth, customerId: 3, address })).toMatchObject({ found: true, data: { id: 9 } });
  });

  it('a documented empty duplicate answer returns the exact stored address or a clear error', async () => {
    const { runCreateCustomerAddress } = await import('../src/lib/common/shared-runs');
    const stored = [{ ...address, id: 1, phone: '111' }, { ...address, id: 2, phone: '222' }];
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockImplementation(async ({ method }) => (method === HttpMethod.POST ? { status: 200, headers: {}, body: {} } : list({ data: stored })));
    const create = (phone: string) => runCreateCustomerAddress({ auth, customerId: 3, address: { ...address, phone } });
    expect(await create('222')).toMatchObject({ already_existed: true, data: [{ id: 2 }] });
    expect(await create('(1) 11')).toMatchObject({ already_existed: true, data: [{ id: 1 }] });
    await expect(create('333')).rejects.toThrow('already has this address');
    stored.unshift({ ...address, id: 5, phone: '222', company: 'Acme' }, { ...address, id: 6, phone: '222', state_or_province: 'Other' });
    expect(await create('222')).toMatchObject({ data: [{ id: 2 }] });
    stored.unshift({ ...address, id: 7, phone: '' }, { ...address, id: 8, phone: 'N/A' });
    expect(await create('N/A')).toMatchObject({ data: [{ id: 8 }] });
    spy.mockImplementation(async ({ method }) =>
      method === HttpMethod.POST ? { status: 200, headers: {}, body: {} } : list({ data: [{ ...address, id: 5, phone: '222', company: 'Acme' }], totalPages: 21 }));
    await expect(create('222')).rejects.toThrow('not among the first 5000');
    spy.mockImplementation(async ({ method }) => (method === HttpMethod.POST ? { status: 200, headers: {}, body: {} } : list({ data: [] })));
    await expect(create('222')).rejects.toThrow('already has this address');
    expect(spy).toHaveBeenCalled();
  });

  it('create a product sends category ids, ignores an empty list and unwraps a partly saved product', async () => {
    const { createAProduct } = await import('../src/lib/actions/create-a-product');
    const propsValue = { name: 'Shirt', type: 'physical', weight: 1, price: 2 };
    const errors = { status: 422, title: 'URL not saved', type: '/docs', errors: { custom_url: 'taken' } };
    const spy = mockResponse({ status: 207, body: { data: [{ id: 9 }], errors, meta: {} } });
    expect(await runAction({ action: createAProduct, propsValue: { ...propsValue, category_ids: '[12, 15]' } })).toMatchObject({
      data: { id: 9 },
      partial_failure: 'BigCommerce saved the record but not all of its values: URL not saved - custom_url: taken',
    });
    expect(spy.mock.calls[0][0].body).toMatchObject({ categories: [12, 15] });
    await runAction({ action: createAProduct, propsValue: { ...propsValue, category_ids: '[]' } });
    expect(spy.mock.calls[1][0].body).toEqual(propsValue);
    await expect(runAction({ action: createAProduct, propsValue: { ...propsValue, category_ids: ',' } })).rejects.toThrow('Category IDs');
  });

  it('refuses rounded ids, several emails and lists of objects', async () => {
    const { findOrCreateCustomer } = await import('../src/lib/actions/find-or-create-customer');
    const { createBlogPostAi } = await import('../src/lib/actions/create-blog-post-ai');
    const spy = mockResponse({ status: 200, body: { id: 1 } });
    expect(() => parseIdList({ value: '9007199254740993', field: 'ids' })).toThrow('ids');
    await expect(runAction({ action: findOrCreateCustomer, propsValue: { email: 'a@b.co,c@d.co' } })).rejects.toThrow('one address');
    await expect(runAction({ action: findOrCreateCustomer, propsValue: {} })).rejects.toThrow('Email is empty');
    const post = { title: 't', body: 'b', is_published: 'no' };
    await expect(runAction({ action: createBlogPostAi, propsValue: { ...post, tags: '[{"name":"news","id":1}]' } })).rejects.toThrow('tags must hold only texts or numbers');
    expect(spy).not.toHaveBeenCalled();
    await runAction({ action: createBlogPostAi, propsValue: { ...post, tags: '["news", null]' } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ tags: ['news'] });
  });

  it('a customer another run created in between is returned, other errors stay', async () => {
    const { findOrCreateCustomer } = await import('../src/lib/actions/find-or-create-customer');
    const propsValue = { email: 'a@b.co', first_name: 'a', last_name: 'b' };
    const refused = new HttpError(undefined, { status: 422, responseBody: { title: 'email already in use' } });
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(list({ data: [] })).mockRejectedValueOnce(refused).mockResolvedValueOnce(list({ data: [{ id: 5 }] }));
    expect(await runAction({ action: findOrCreateCustomer, propsValue })).toEqual({ found: true, data: [{ id: 5 }] });
    spy.mockResolvedValueOnce(list({ data: [] })).mockRejectedValueOnce(refused).mockResolvedValueOnce(list({ data: [] }));
    await expect(runAction({ action: findOrCreateCustomer, propsValue })).rejects.toThrow('email already in use');
  });

  it('find or create product looks at the SKU, then variant SKUs, then the name', async () => {
    const { findOrCreateProduct } = await import('../src/lib/actions/find-or-create-product');
    const propsValue = { name: ' Shirt ', sku: ' S-1 ', type: 'physical', weight: 1, price: 2, category_ids: '12, 15' };
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce(list({ data: [] })).mockResolvedValueOnce(list({ data: [{ id: 1, product_id: 8 }] })).mockResolvedValueOnce(list({ data: [{ id: 8 }] }));
    expect(await runAction({ action: findOrCreateProduct, propsValue })).toEqual({ found: true, data: [{ id: 8 }] });
    expect(spy.mock.calls.map(([request]) => [request.url.split('/v3')[1], request.queryParams])).toEqual([
      ['/catalog/products', { sku: 'S-1' }], ['/catalog/variants', { sku: 'S-1' }], ['/catalog/products', { 'id:in': '8' }],
    ]);
    spy.mockClear();
    spy.mockResolvedValueOnce(list({ data: [] })).mockResolvedValueOnce(list({ data: [] })).mockResolvedValueOnce(list({ data: [] }))
      .mockResolvedValueOnce({ status: 207, headers: {}, body: { data: { id: 9 }, errors: { custom_url: 'taken' } } });
    expect(await runAction({ action: findOrCreateProduct, propsValue })).toMatchObject({ found: false, data: { id: 9 }, partial_failure: expect.stringContaining('custom_url: taken') });
    expect(spy.mock.calls[3][0]).toMatchObject({ method: HttpMethod.POST, body: { name: 'Shirt', sku: 'S-1', categories: [12, 15] } });
  });
});

describe('dates and tags', () => {
  it('rejects days that do not exist and reads a time without a zone as UTC', () => {
    for (const value of ['2026-02-30', '2026-04-31T10:00:00Z', '2026-13-01', '2026-01-31Z']) {
      expect(() => parseIsoDate({ value, field: 'd' })).toThrow('ISO 8601');
    }
    expect(toRfc2822({ value: '2026-01-31T15:00:00', field: 'd' })).toBe('Sat, 31 Jan 2026 15:00:00 +0000');
    expect(() => toRfc2822({ value: '2026-02-30T10:00:00Z', field: 'd' })).toThrow();
  });

  it('list orders includes the whole last day and accepts RFC 2822', async () => {
    const { listOrders } = await import('../src/lib/actions/list-orders');
    const spy = mockResponse({ status: 200, body: [] });
    await runAction({ action: listOrders, propsValue: { min_date_created: 'Thu, 20 Apr 2017 11:32:00 -0400', max_date_created: '2026-02-28' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ min_date_created: '2017-04-20T15:32:00.000Z', max_date_created: '2026-02-28T23:59:59Z' });
    await runAction({ action: listOrders, propsValue: { min_date_created: '2026-02-01' } });
    expect(spy.mock.calls[1][0].queryParams).toEqual({ min_date_created: '2026-02-01T00:00:00Z' });
    await expect(runAction({ action: listOrders, propsValue: { max_date_created: '31 Feb 2026 10:00:00 GMT' } })).rejects.toThrow('not a valid date');
  });

  it('blog post tags drop blanks and refuse objects', async () => {
    const { createBlogPost } = await import('../src/lib/actions/create-blog-post');
    const spy = mockResponse({ status: 200, body: { id: 1 } });
    await runAction({ action: createBlogPost, propsValue: { title: 't', body: 'b', tags: [' news ', null, '', 7] } });
    expect(spy.mock.calls[0][0].body).toMatchObject({ tags: ['news', '7'] });
    await expect(runAction({ action: createBlogPost, propsValue: { title: 't', body: 'b', tags: [{ name: 'x' }] } })).rejects.toThrow('list of objects');
  });
});

describe('errors a user can act on', () => {
  const failWith = async (error: unknown) => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(error);
    return bigCommerceApiService.updateOrder({ auth, orderId: 1, payload: {} }).then(() => '', (err: Error) => err.message);
  };
  const http = ({ status, responseBody }: { status: number; responseBody: unknown }) => new HttpError(undefined, { status, responseBody });

  it('shows the v2 reason, the network cause and a missing store', async () => {
    expect(await failWith(http({ status: 400, responseBody: [{ message: 'The field is invalid.', details: { invalid_reason: 'unknown status' } }] }))).toContain('unknown status');
    const refused = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND api'), { code: 'ENOTFOUND' }) });
    expect(await failWith(refused)).toMatch(/fetch failed \(getaddrinfo ENOTFOUND api\)$/);
    const missing = await failWith(http({ status: 404, responseBody: '<!DOCTYPE html><html><body>404</body></html>' }));
    expect(missing).toContain('Check the Store Hash');
    expect(missing).not.toContain('<');
    expect(await failWith(http({ status: 500, responseBody: { title: 'Oops.' } }))).toContain('Oops. The change may still');
  });

  it('gives up after 60 seconds and says so, and does not advise a retry of a refused request', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect(await failWith(aborted)).toContain('no answer within 60 seconds. The change may still');
    expect(vi.mocked(httpClient.sendRequest).mock.calls[0][0]).toMatchObject({ timeout: 60_000 });
    const refused = await failWith(http({ status: 413, responseBody: '<html><title>Too Large</title></html>' }));
    expect(refused).toContain('refused the request');
    expect(await failWith(http({ status: 401, responseBody: '<html></html>' }))).toContain('refused the Access Token');
    const noRoute = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENETUNREACH', syscall: 'connect', message: 'connect ENETUNREACH' } });
    expect(await failWith(noRoute)).not.toContain('may still');
    const lost = Object.assign(new TypeError('fetch failed'), { cause: { code: 'EHOSTUNREACH', syscall: 'read', message: 'read EHOSTUNREACH' } });
    expect(await failWith(lost)).toContain('may still');
    const allFailed = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT', errors: [{ syscall: 'connect' }, { syscall: 'connect' }] } });
    expect(await failWith(allFailed)).not.toContain('may still');
    expect(refused).not.toContain('Try again');
  });

  it('a partly saved blog post does not give its own title as the reason', async () => {
    mockResponse({ status: 207, body: { id: 4, title: 'Summer sale' } });
    expect(await bigCommerceApiService.createBlogPost({ auth, payload: {} })).toEqual({
      id: 4, title: 'Summer sale', partial_failure: 'BigCommerce saved the record but not all of its values.',
    });
  });

  it('a custom API call sends the access token to BigCommerce only', async () => {
    const { bigcommerce } = await import('../src/index');
    const action = bigcommerce.getAction('custom_api_call');
    if (!action) throw new Error('custom_api_call is missing');
    const spy = mockResponse({ status: 200, body: {} });
    const tokenFor = async (url: string) => {
      await runAction({ action, propsValue: { url: { url }, method: 'GET', headers: {}, queryParams: {} } });
      return spy.mock.calls.at(-1)?.[0].headers?.['X-Auth-Token'];
    };
    expect(await tokenFor('/v3/customers')).toBe('token');
    expect(await tokenFor('https://api.bigcommerce.com/stores/abc123/v2/store')).toBe('token');
    for (const url of ['https://evil.test/x', 'https://bigcommerce.com.evil.test/x', 'https://evil.test@evil.test/bigcommerce.com', 'http://api.bigcommerce.com/x']) {
      expect(await tokenFor(url), url).toBeUndefined();
    }
  });

  it('never repeats a broken access token in the error', async () => {
    const broken = { storeHash: 'abc', accessToken: 'tok\nen-secret' };
    const error = await bigCommerceApiService.fetchOrderStatuses({ auth: broken }).then(() => '', (err: Error) => err.message);
    expect(error).toContain('Access Token');
    expect(error).not.toContain('secret');
  });

  it('keeps the reason of a refused connection', async () => {
    const { bigcommerceAuth } = await import('../src/lib/common/auth');
    mockHttpError({ status: 403, body: { title: 'platform limit exceeded' } });
    const result = await Reflect.apply(bigcommerceAuth.validate ?? (() => undefined), bigcommerceAuth, [{ auth }]);
    expect(result).toMatchObject({ valid: false, error: expect.stringContaining('platform limit exceeded') });
    expect(vi.mocked(httpClient.sendRequest).mock.calls[0][0]).toMatchObject({ timeout: 30_000 });
  });

  it('deleting a product that is already gone succeeds, a missing store does not', async () => {
    mockHttpError({ status: 404, body: { title: 'Not found' } });
    await expect(bigCommerceApiService.deleteProduct({ auth, productId: 4 })).resolves.toBeUndefined();
    mockHttpError({ status: 404, body: '<html>404</html>' });
    await expect(bigCommerceApiService.deleteProduct({ auth, productId: 4 })).rejects.toThrow('Store Hash');
  });

  it('update a product sends only the filled fields', async () => {
    const { updateAProduct } = await import('../src/lib/actions/update-a-product');
    const spy = mockResponse({ status: 200, body: { data: { id: 4 } } });
    await runAction({ action: updateAProduct, propsValue: { productId: '4', name: '', sku: undefined, price: 0, brand_id: null } });
    expect(spy.mock.calls[0][0]).toMatchObject({ method: HttpMethod.PUT });
    expect(spy.mock.calls[0][0].body).toEqual({ price: 0 });
  });

  it('accepts the permanent URL of a second storefront', () => {
    expect(normalizeStoreHash('https://store-abcd1234-2.mybigcommerce.com')).toBe('abcd1234');
  });
});

describe('customer dropdown', () => {
  const load = async () => {
    const { customerDropdown } = await import('../src/lib/common/props');
    return Reflect.apply(customerDropdown({ required: true }).options, undefined, [{ auth: { props: auth } }]);
  };
  const page = ({ id, total }: { id: number; total: number }) => ({
    status: 200, headers: {}, body: { data: [{ id, first_name: 'A', last_name: String(id), email: `${id}@b.co` }], meta: { pagination: { total_pages: total } } },
  });

  it('loads every page in order and says when customers are missing', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async ({ queryParams }) => page({ id: Number(queryParams?.['page']), total: 7 }));
    const all = await load();
    expect(all.options.map((option: { value: number }) => option.value)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(all.options[0].label).toBe('A 1 (1@b.co)');
    expect(all.placeholder).toBeUndefined();
    expect(spy.mock.calls.map(([request]) => request.timeout)).toEqual(Array(7).fill(10_000));
    spy.mockImplementation(async ({ queryParams }) => page({ id: Number(queryParams?.['page']), total: 25 }));
    expect((await load()).placeholder).toContain('Showing 20 customers');
  });

  it('retries a failed page once after a pause and never offers a list with a hole', async () => {
    vi.useFakeTimers();
    const loadWithTimers = async () => {
      const pending = load();
      await vi.advanceTimersByTimeAsync(5_000);
      return pending;
    };
    let failures = 0;
    let failingPage = '1';
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async ({ queryParams }) => {
      if (queryParams?.['page'] === failingPage && failures-- > 0) throw http429();
      return page({ id: Number(queryParams?.['page']), total: 3 });
    });
    failures = 1;
    expect((await loadWithTimers()).options.map((option: { value: number }) => option.value)).toEqual([1, 2, 3]);
    failures = 1;
    failingPage = '2';
    expect((await loadWithTimers()).options).toHaveLength(3);
    failures = 2;
    expect(await loadWithTimers()).toMatchObject({ disabled: true, options: [], placeholder: expect.stringContaining('slow down') });
    vi.useRealTimers();
  });

  function http429() {
    return new HttpError(undefined, { status: 429, responseBody: { title: 'slow down' } });
  }
});
