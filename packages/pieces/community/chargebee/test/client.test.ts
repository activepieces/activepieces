import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chargebee } from '../src/index';
import {
  chargebeeRequest,
  getChargebeeBaseUrl,
  normalizeChargebeeSite,
} from '../src/lib/common/client';

function mockResponse({ body }: { body: unknown }) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body });
}

function auth() {
  return { props: { site: 'acme-test', api_key: 'key_123' } };
}

async function runAction({
  name,
  propsValue,
}: {
  name: string;
  propsValue: Record<string, unknown>;
}) {
  const action = chargebee.getAction(name);
  if (!action) {
    throw new Error(`missing action ${name}`);
  }
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const runFn = action.run;
  if (typeof runFn !== 'function') {
    throw new Error(`action ${name} has no run`);
  }
  return Promise.resolve(
    Reflect.apply(runFn, action, [{ ...base, propsValue, auth: auth() }])
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('registration', () => {
  it('registers every action and trigger', () => {
    expect(Object.keys(chargebee.actions()).sort()).toEqual(
      [
        'add_charge_to_subscription',
        'cancel_subscription',
        'create_customer',
        'create_subscription',
        'custom_api_call',
        'get_customer',
        'get_invoice',
        'get_subscription',
        'get_transaction',
        'list_customers',
        'list_invoices',
        'list_item_prices',
        'list_subscriptions',
        'list_transactions',
        'pause_subscription',
        'reactivate_subscription',
        'resume_subscription',
        'update_customer',
        'update_subscription_item',
      ].sort()
    );
    expect(Object.keys(chargebee.triggers()).sort()).toEqual(
      [
        'customer_created',
        'invoice_generated',
        'payment_failed',
        'payment_succeeded',
        'subscription_cancelled',
        'subscription_changed',
        'subscription_created',
        'subscription_renewed',
      ].sort()
    );
  });

  it('gives every non-custom action an outputSchema', () => {
    const missing = Object.values(chargebee.actions()).filter(
      (action) => action.name !== 'custom_api_call' && !action.outputSchema
    );
    expect(missing.map((action) => action.name)).toEqual([]);
  });
});

describe('site normalisation', () => {
  it.each([
    ['acme', 'acme'],
    [' Acme-Test ', 'acme-test'],
    ['acme.chargebee.com', 'acme'],
    ['https://acme-test.chargebee.com/', 'acme-test'],
    ['https://acme.chargebee.com/api/v2', 'acme'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeChargebeeSite(input)).toBe(expected);
  });

  it.each(['evil.io/x', 'acme.chargebee.com.evil.io', 'user@acme', ''])(
    'rejects %s',
    (input) => {
      expect(() => normalizeChargebeeSite(input)).toThrow(/site is invalid/);
    }
  );

  it('builds the base url', () => {
    expect(getChargebeeBaseUrl('https://acme.chargebee.com')).toBe(
      'https://acme.chargebee.com/api/v2'
    );
  });
});

describe('error mapping', () => {
  it('reports status and api_error_code without the request body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('email=secret%40x.com', {
        status: 400,
        responseBody: {
          message: 'email : invalid email',
          api_error_code: 'param_wrong_value',
        },
      })
    );
    const error = await chargebeeRequest({
      site: 'acme',
      apiKey: 'k',
      method: HttpMethod.POST,
      path: '/customers',
      body: { email: 'secret@x.com' },
      operation: 'create customer',
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    const message = error instanceof Error ? error.message : '';
    expect(message).toBe(
      'Chargebee create customer failed (status 400, api_error_code param_wrong_value): email : invalid email'
    );
    expect(message).not.toContain('secret');
  });

  it('keeps the text of a non-JSON error body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('', {
        status: 503,
        responseBody: '<html><body><h1>Site under maintenance</h1></body></html>',
      })
    );
    const error = await chargebeeRequest({
      site: 'acme',
      apiKey: 'k',
      method: HttpMethod.GET,
      path: '/customers',
      operation: 'list customers',
    }).catch((e: unknown) => e);
    const message = error instanceof Error ? error.message : '';
    expect(message).toBe('Chargebee list customers failed (status 503): Site under maintenance');
  });

  it.each([
    ['<html><head><style>body{margin:0}</style><script>var a=1;</script></head><body><h1>502 Bad Gateway</h1></body></html>', '502 Bad Gateway'],
    ['<p>Rate &amp; limit</p>', 'Rate & limit'],
    ['value a < b and c > d', 'value a < b and c > d'],
  ])('reads the text of error body %s', async (responseBody, expected) => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError('', { status: 502, responseBody }));
    const error = await chargebeeRequest({
      site: 'acme',
      apiKey: 'k',
      method: HttpMethod.GET,
      path: '/customers',
      operation: 'list customers',
    }).catch((e: unknown) => e);
    expect(error instanceof Error ? error.message : '').toBe(`Chargebee list customers failed (status 502): ${expected}`);
  });

  it('says a POST may have been applied on a network error', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new Error('fetch failed')
    );
    await expect(
      chargebeeRequest({
        site: 'acme',
        apiKey: 'k',
        method: HttpMethod.POST,
        path: '/customers',
        operation: 'create customer',
      })
    ).rejects.toThrow(/may still have been applied/);
  });

  it('redacts bodies and sends basic auth', async () => {
    const spy = mockResponse({ body: { customer: { id: 'c1' } } });
    await runAction({ name: 'get_customer', propsValue: { customer_id: ' a/b ' } });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('https://acme-test.chargebee.com/api/v2/customers/a%2Fb');
    expect(request.redactBodyInErrors).toBe(true);
    expect(request.headers?.['Authorization']).toBe(
      `Basic ${Buffer.from('key_123:').toString('base64')}`
    );
  });
});

describe('actions', () => {
  it('create_subscription encodes the customer id', async () => {
    const spy = mockResponse({ body: { subscription: { id: 's1' } } });
    await runAction({
      name: 'create_subscription',
      propsValue: { customer_id: 'cust 1', item_price_id: 'basic-USD-monthly', quantity: 2 },
    });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe(
      'https://acme-test.chargebee.com/api/v2/customers/cust%201/subscription_for_items'
    );
    expect(request.body).toBe(
      'subscription_items[item_price_id][0]=basic-USD-monthly&subscription_items[quantity][0]=2'
    );
  });

  it('list_customers builds filters and unwraps items', async () => {
    const spy = mockResponse({
      body: { list: [{ customer: { id: 'c1' } }], next_offset: '["1"]' },
    });
    const result = await runAction({
      name: 'list_customers',
      propsValue: { email: ' a@b.com ', limit: 10 },
    });
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/customers?limit=10&email[is]=a%40b.com'
    );
    expect(result).toEqual({ items: [{ id: 'c1' }], next_offset: '["1"]' });
  });

  it('list actions serialise an array next_offset so it can be passed back as Offset', async () => {
    mockResponse({
      body: {
        list: [{ customer: { id: 'c1' } }],
        next_offset: ['1795688363000', '102882'],
      },
    });
    const result = await runAction({ name: 'list_customers', propsValue: {} });
    expect(result).toEqual({
      items: [{ id: 'c1' }],
      next_offset: '["1795688363000","102882"]',
    });
  });

  it('list actions throw on an unexpected response shape', async () => {
    mockResponse({ body: { customers: [] } });
    await expect(
      runAction({ name: 'list_customers', propsValue: {} })
    ).rejects.toThrow(/unexpected response/);
  });

  it('list actions reject an out-of-range limit before calling Chargebee', async () => {
    const spy = mockResponse({ body: { list: [] } });
    await expect(
      runAction({ name: 'list_invoices', propsValue: { limit: 500 } })
    ).rejects.toThrow(/between 1 and 100/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('list_subscriptions sends item_price_id[in] and keeps customer', async () => {
    const spy = mockResponse({
      body: { list: [{ subscription: { id: 's1' }, customer: { id: 'c1' } }] },
    });
    const result = await runAction({
      name: 'list_subscriptions',
      propsValue: { customer_id: 'c1', status: 'active', item_price_ids: 'a, b' },
    });
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/subscriptions?limit=25&customer_id[is]=c1&status[is]=active&item_price_id[in]=%5B%22a%22%2C%22b%22%5D'
    );
    expect(result).toEqual({
      items: [{ subscription: { id: 's1' }, customer: { id: 'c1' } }],
      next_offset: null,
    });
  });

  it('list_item_prices unwraps item_price', async () => {
    const spy = mockResponse({ body: { list: [{ item_price: { id: 'p1' } }] } });
    const result = await runAction({
      name: 'list_item_prices',
      propsValue: { status: 'active', item_type: 'plan', name_starts_with: 'Ba' },
    });
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/item_prices?limit=25&item_type[is]=plan&status[is]=active&name[starts_with]=Ba'
    );
    expect(result).toEqual({ items: [{ id: 'p1' }], next_offset: null });
  });

  it('list_item_prices sends no status filter for Any Status and active when empty', async () => {
    const spy = mockResponse({ body: { list: [] } });
    await runAction({ name: 'list_item_prices', propsValue: { status: 'any' } });
    await runAction({ name: 'list_item_prices', propsValue: {} });
    expect(spy.mock.calls[0][0].url).toBe('https://acme-test.chargebee.com/api/v2/item_prices?limit=25');
    expect(spy.mock.calls[1][0].url).toBe('https://acme-test.chargebee.com/api/v2/item_prices?limit=25&status[is]=active');
  });

  it('list_invoices sorts by date desc', async () => {
    const spy = mockResponse({ body: { list: [{ invoice: { id: '9' } }] } });
    await runAction({ name: 'list_invoices', propsValue: { subscription_id: 's1' } });
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/invoices?limit=25&subscription_id[is]=s1&sort_by[desc]=date'
    );
  });

  it('get_invoice and get_subscription accept numeric ids', async () => {
    const spy = mockResponse({ body: { invoice: { id: '9' } } });
    await runAction({ name: 'get_invoice', propsValue: { invoice_id: 9 } });
    await runAction({ name: 'get_subscription', propsValue: { subscription_id: ' s1 ' } });
    expect(spy.mock.calls[0][0].url).toBe('https://acme-test.chargebee.com/api/v2/invoices/9');
    expect(spy.mock.calls[1][0].url).toBe('https://acme-test.chargebee.com/api/v2/subscriptions/s1');
  });

  it('reactivate_subscription posts to reactivate', async () => {
    const spy = mockResponse({ body: { subscription: { id: 's1' } } });
    await runAction({ name: 'reactivate_subscription', propsValue: { subscription_id: 's1' } });
    expect(spy.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(spy.mock.calls[0][0].url).toBe(
      'https://acme-test.chargebee.com/api/v2/subscriptions/s1/reactivate'
    );
  });

  it('update_customer sends only non-blank fields', async () => {
    const spy = mockResponse({ body: { customer: { id: 'c1' } } });
    await runAction({
      name: 'update_customer',
      propsValue: { customer_id: 'c1', first_name: ' Ann ', last_name: '', email: '   ', company: undefined },
    });
    expect(spy.mock.calls[0][0].body).toBe('first_name=Ann');
  });

  it('update_customer refuses an empty update', async () => {
    const spy = mockResponse({ body: {} });
    await expect(
      runAction({ name: 'update_customer', propsValue: { customer_id: 'c1', email: '' } })
    ).rejects.toThrow(/at least one field/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('update_customer ignores the auth and unknown keys the engine leaves in propsValue', async () => {
    const spy = mockResponse({ body: { customer: { id: 'c1' } } });
    await runAction({
      name: 'update_customer',
      propsValue: { customer_id: 'c1', company: 'Acme', auth: auth(), stale_prop: 'x' },
    });
    expect(spy.mock.calls[0][0].body).toBe('company=Acme');
    await expect(
      runAction({ name: 'update_customer', propsValue: { customer_id: 'c1', auth: auth() } })
    ).rejects.toThrow(/at least one field/);
  });

  it('rejects a blank required id', async () => {
    await expect(
      runAction({ name: 'get_customer', propsValue: { customer_id: '  ' } })
    ).rejects.toThrow(/Customer ID is required/);
  });
});

describe('input edge cases', () => {
  it('accepts a site with a port, a blank limit and drops non-finite numbers', async () => {
    const { normalizeChargebeeSite, resolveLimit, optionalTrimmed } = await import('../src/lib/common/client');
    expect(normalizeChargebeeSite('https://acme.chargebee.com:443')).toBe('acme');
    expect(resolveLimit('   ')).toBe(25);
    expect(optionalTrimmed(Number.NaN)).toBeUndefined();
    expect(optionalTrimmed(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it('reads a numeric text timestamp as milliseconds', async () => {
    const { toUnixSeconds } = await import('../src/lib/common/time-extra');
    expect(toUnixSeconds({ value: '1764547200000', label: 'Date' })).toBe(1764547200);
    expect(() => toUnixSeconds({ value: '1764547200', label: 'Date' })).toThrow('multiply it by 1000');
    expect(() => toUnixSeconds({ value: 'soon', label: 'Date' })).toThrow('not a valid date');
  });
});
