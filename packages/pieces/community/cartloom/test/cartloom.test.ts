import { afterEach, describe, expect, test, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import '../src/index';
import { createDiscountAction } from '../src/lib/actions/create-discount';
import { cartloomCustomApiCall } from '../src/lib/actions/custom-api-call';
import { getAllDiscountsAction } from '../src/lib/actions/get-discounts';
import { getOrderDateAction } from '../src/lib/actions/get-orders-date';
import { getOrderEmailAction } from '../src/lib/actions/get-orders-date-email';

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

  test('allows a capitalised domain', async () => {
    const sendRequest = mockResponse({});
    await callApi({
      url: 'https://acme.cartloom.com/api/products/list',
      domain: 'Acme',
    });
    expect(sendRequest).toHaveBeenCalledTimes(1);
  });

  test.each([
    'https://evil.com/api',
    'https://other.cartloom.com/api',
    'http://acme.cartloom.com/api',
    'https://acme.cartloom.com:8443/api',
    'https://user:pass@acme.cartloom.com/api',
    '//evil.com/api',
  ])('refuses %s without sending a request', async (url) => {
    const sendRequest = mockResponse({});
    await expect(callApi({ url })).rejects.toThrow('acme.cartloom.com');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test.each(['evil.com/', 'evil.com#', 'user@evil.com/'])(
    'refuses the domain %s without sending a request',
    async (domain) => {
      const sendRequest = mockResponse({});
      await expect(callApi({ url: '/products/list', domain })).rejects.toThrow(
        'Cartloom Domain'
      );
      expect(sendRequest).not.toHaveBeenCalled();
    }
  );

  test('always sends the connection key and never follows redirects', async () => {
    const sendRequest = mockResponse({});
    await callApi({
      url: '/products/list',
      headers: { 'x-api-key': 'other', Authorization: 'Bearer mine' },
      followRedirects: true,
    });
    expect(sendRequest.mock.calls[0][0].headers).toStrictEqual({
      Authorization: 'Bearer mine',
      'X-API-KEY': 'key_test',
    });
    expect(sendRequest.mock.calls[0][0].followRedirects).toBe(false);
  });
});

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
  headers,
  followRedirects,
}: {
  url: string;
  domain?: string;
  headers?: Record<string, string>;
  followRedirects?: boolean;
}) {
  return cartloomCustomApiCall.run(
    contextFor({
      domain,
      propsValue: {
        method: 'GET',
        url: { url },
        headers,
        followRedirects,
      },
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
