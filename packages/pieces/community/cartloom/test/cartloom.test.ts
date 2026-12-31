import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpError, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import '../src/index';
import { createDiscountAction } from '../src/lib/actions/create-discount';
import { cartloomCustomApiCall } from '../src/lib/actions/custom-api-call';
import { getAllDiscountsAction } from '../src/lib/actions/get-discounts';
import { getOrderDateAction } from '../src/lib/actions/get-orders-date';
import { getOrderEmailAction } from '../src/lib/actions/get-orders-date-email';
import { buildProductsDropdown } from '../src/lib/props';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('cartloom request bodies', () => {
  test('blank optional discount fields never reach the body', async () => {
    const sendRequest = mockResponse({});
    await createDiscountAction.run(
      contextFor({ propsValue: discountProps({}) })
    );
    expect(sendRequest.mock.calls[0][0].body).toStrictEqual({
      enabled: 1,
      auto: 0,
      unlimited: 0,
      self_destruct: 0,
      apply_once: 0,
      title: 'Summer Sale',
      type: 'fixed',
      amount: 10,
      target: 'all',
      start_date: '2026-03-10',
      stop_date: '2026-03-20',
    });
  });

  test('sends unset toggles as 0', async () => {
    const sendRequest = mockResponse({});
    await createDiscountAction.run(
      contextFor({
        propsValue: discountProps({
          enabled: undefined,
          auto: undefined,
          unlimited: undefined,
          selfDestruct: undefined,
          applyOnce: undefined,
        }),
      })
    );
    expect(sendRequest.mock.calls[0][0].body).toMatchObject({
      enabled: 0,
      auto: 0,
      unlimited: 0,
      self_destruct: 0,
      apply_once: 0,
    });
  });

  test('searches orders by email with both dates', async () => {
    const sendRequest = mockResponse({});
    await getOrderEmailAction.run(
      contextFor({
        propsValue: {
          email: 'jane@example.com',
          start: '2026-03-01T00:00:00.000Z',
          end: '2026-03-31T15:30:00.000Z',
        },
      })
    );
    expect(sendRequest.mock.calls[0][0].body).toStrictEqual({
      search_type: 'email',
      keyword: 'jane@example.com',
      start_date: '2026-03-01',
      end_date: '2026-03-31',
    });
  });

  test('keeps a value of 0', async () => {
    const sendRequest = mockResponse({});
    await createDiscountAction.run(
      contextFor({
        propsValue: discountProps({ targetQuantity: 0, allowance: 0 }),
      })
    );
    expect(sendRequest.mock.calls[0][0].body).toMatchObject({
      target_quantity: 0,
      allowance: 0,
    });
  });

  test('sends the order end date as a date', async () => {
    const sendRequest = mockResponse({});
    await getOrderDateAction.run(
      contextFor({
        propsValue: {
          start: '2026-03-01T00:00:00.000Z',
          end: '2026-03-10T15:30:00.000Z',
        },
      })
    );
    expect(sendRequest.mock.calls[0][0].body).toStrictEqual({
      start_date: '2026-03-01',
      end_date: '2026-03-10',
    });
  });

  test('defaults the order end date to today', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-05T12:00:00.000Z'));
    const sendRequest = mockResponse({});
    await getOrderDateAction.run(
      contextFor({ propsValue: { start: '2026-03-01T00:00:00.000Z' } })
    );
    expect(sendRequest.mock.calls[0][0].body).toStrictEqual({
      start_date: '2026-03-01',
      end_date: '2026-04-05',
    });
  });

  test('returns no items for an empty list', async () => {
    mockResponse([]);
    await expect(
      getAllDiscountsAction.run(contextFor({ propsValue: {} }))
    ).resolves.toStrictEqual({ success: true, data: [] });
  });
});

describe('cartloom custom api call', () => {
  test.each([
    ['/products/list', 'https://acme.cartloom.com/api/products/list'],
    ['products/list', 'https://acme.cartloom.com/api/products/list'],
    [
      'https://acme.cartloom.com/api/orders/list',
      'https://acme.cartloom.com/api/orders/list',
    ],
  ])('sends %s to the store', async (url, expected) => {
    const sendRequest = mockResponse({});
    await callApi({ url });
    expect(sendRequest.mock.calls[0][0].url).toBe(expected);
  });

  test('sends the key to the store when the domain is capitalised', async () => {
    const sendRequest = mockResponse({});
    await callApi({
      url: 'https://acme.cartloom.com/api/products/list',
      domain: 'Acme',
    });
    expect(sendRequest.mock.calls[0][0].headers).toStrictEqual(KEY_HEADER);
  });

  test.each([
    'http://acme.cartloom.com/api/orders/list?a=1',
    'http://acme.cartloom.com:80/api/orders/list?a=1',
    ' HTTP://ACME.cartloom.com/api/orders/list?a=1 ',
  ])('calls %s over https with the key', async (url) => {
    const sendRequest = mockResponse({});
    await callApi({ url });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      url: 'https://acme.cartloom.com/api/orders/list?a=1',
      headers: KEY_HEADER,
    });
  });

  test.each([
    'https://evil.com/api',
    'http://evil.com/api',
    'https://other.cartloom.com/api',
    'https://acme.cartloom.com.evil.com/api',
    'https://acme.cartloom.com@evil.com/api',
  ])('calls %s without the key', async (url) => {
    const sendRequest = mockResponse({});
    await callApi({ url });
    expect(sendRequest.mock.calls[0][0].url).toBe(url);
    expect(JSON.stringify(sendRequest.mock.calls[0][0])).not.toContain(
      'key_test'
    );
  });

  test('keeps a protocol-relative URL on the store', async () => {
    const sendRequest = mockResponse({});
    await callApi({ url: '//evil.com/api' });
    expect(new URL(sendRequest.mock.calls[0][0].url).hostname).toBe(
      'acme.cartloom.com'
    );
  });

  test.each(['evil.com/', 'evil.com#', 'user@evil.com/'])(
    'does not send the key when the domain is %s',
    async (domain) => {
      const sendRequest = mockResponse({});
      await callApi({ url: '/products/list', domain });
      expect(JSON.stringify(sendRequest.mock.calls[0][0])).not.toContain(
        'key_test'
      );
    }
  );

  test('passes headers, query lists and Follow redirects through', async () => {
    const sendRequest = mockResponse({});
    await callApi({
      url: '/orders/list',
      extra: {
        headers: { 'X-API-KEY': 'other', Authorization: 'Bearer mine' },
        queryParams: { ids: [1, 2] },
        followRedirects: true,
      },
    });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      headers: { Authorization: 'Bearer mine', ...KEY_HEADER },
      queryParams: { ids: [1, 2] },
      followRedirects: true,
    });
  });

  test('sends a list of numbers in the query string', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}'));
    await callApi({
      url: '/orders/list',
      extra: { queryParams: { ids: [1, 2] } },
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://acme.cartloom.com/api/orders/list?ids=1%2C2'
    );
  });

  test('returns an invalid URL as output when asked to', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    await expect(
      callApi({ url: 'https://', extra: { failsafe: true } })
    ).resolves.toMatchObject({ response: { status: 0 } });
    await expect(callApi({ url: 'https://' })).rejects.toThrow('Invalid URL');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('cartloom products dropdown', () => {
  test.each([
    [401, {}, "Couldn't load products. Check your connection."],
    [403, {}, "Couldn't load products. Check your connection."],
    [
      429,
      {},
      "Couldn't load products. Too many requests: wait a moment and try again.",
    ],
    [
      500,
      { error: 'Store is offline' },
      "Couldn't load products. Cartloom said: Store is offline",
    ],
    [502, '<html></html>', "Couldn't load products."],
  ])('explains a %s', async (status, responseBody, placeholder) => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status, responseBody })
    );
    await expect(
      buildProductsDropdown({ domain: 'acme', apiKey: 'key_test' })
    ).resolves.toStrictEqual({ options: [], disabled: true, placeholder });
  });

  test('does not blame the connection for a network failure', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new TypeError('fetch failed')
    );
    await expect(
      buildProductsDropdown({ domain: 'acme', apiKey: 'key_test' })
    ).resolves.toMatchObject({ placeholder: "Couldn't load products." });
  });
});

const KEY_HEADER = { 'X-API-KEY': 'key_test' };

function mockResponse(body: unknown) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body });
}

function contextFor({
  propsValue,
  domain = 'acme',
}: {
  propsValue: Record<string, unknown>;
  domain?: string;
}) {
  return Object.assign(Object.create(null), {
    auth: {
      type: AppConnectionType.CUSTOM_AUTH,
      props: { domain, apiKey: 'key_test' },
    },
    propsValue,
  });
}

function callApi({
  url,
  domain,
  extra = {},
}: {
  url: string;
  domain?: string;
  extra?: Record<string, unknown>;
}) {
  return cartloomCustomApiCall.run(
    contextFor({
      domain,
      propsValue: { method: 'GET', url: { url }, ...extra },
    })
  );
}

function discountProps(overrides: Record<string, unknown>) {
  return {
    title: 'Summer Sale',
    enabled: true,
    auto: false,
    unlimited: false,
    selfDestruct: false,
    applyOnce: false,
    type: 'fixed',
    amount: 10,
    target: 'all',
    startDate: '2026-03-10T00:00:00.000Z',
    stopDate: '2026-03-20T00:00:00.000Z',
    code: undefined,
    targetPids: undefined,
    targetAmount: undefined,
    targetQuantity: undefined,
    allowance: undefined,
    ...overrides,
  };
}
