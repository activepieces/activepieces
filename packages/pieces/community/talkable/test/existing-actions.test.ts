import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { talkable } from '../src';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: { sendRequest: (...args: unknown[]) => sendRequest(...args) },
  };
});

afterEach(() => {
  sendRequest.mockReset();
});

describe('compatibility with saved flow steps', () => {
  it('keeps every action name, prop name, prop type and required flag', () => {
    const contract = Object.fromEntries(
      existingActions().map((action) => [
        action.name,
        Object.fromEntries(
          Object.entries(action.props).map(([name, prop]) => [name, prop.required ? `${prop.type} required` : prop.type])
        ),
      ])
    );
    expect(contract).toEqual(EXISTING_ACTIONS);
  });

  it('keeps the dropdown values', () => {
    expect(dropdownValues({ action: 'find_person', prop: 'scope' })).toEqual([
      '/',
      '/referrals_as_advocate',
      '/referrals_as_friend',
      '/rewards',
      '/shares_by',
      '/personal_data',
    ]);
    expect(dropdownValues({ action: 'update-referral-status', prop: 'status' })).toEqual(['approved', 'voided']);
    expect(dropdownValues({ action: 'update_person', prop: 'gated_param_subscribed' })).toEqual(['true', 'false']);
    expect(dropdownValues({ action: 'update_person', prop: 'unsubscribed' })).toEqual(['true', 'false']);
  });

  it('has no sample record as a default value', () => {
    const defaults = existingActions().flatMap((action) =>
      Object.entries(action.props).flatMap(([name, prop]) =>
        prop.defaultValue === undefined ? [] : [[`${action.name}.${name}`, prop.defaultValue]]
      )
    );
    expect(Object.fromEntries(defaults)).toEqual({
      'create_purchase.currency_iso_code': 'USD',
      'create_event.currency_iso_code': 'USD',
      'create_purchases_batch.create_offers': false,
      'create_events_batch.create_offers': false,
    });
  });
});

describe('requests', () => {
  it.each(requestCases())('$action $method $path', async ({ action, propsValue, method, path, queryParams, body }) => {
    sendRequest.mockResolvedValue({ status: 200, headers: {}, body: { ok: true, result: { id: 1 } } });

    const output = await runAction({ action, propsValue });

    expect(sendRequest).toHaveBeenCalledTimes(1);
    const request = sendRequest.mock.calls[0][0];
    expect(request.method).toBe(method);
    expect(request.url).toBe(`https://www.talkable.com/api/v2${path}`);
    expect(request.headers.Authorization).toBe('Bearer key-1');
    expect(request.queryParams ?? {}).toEqual(queryParams ?? {});
    expect(request.body).toEqual(body);
    expect(output).toEqual({ ok: true, result: { id: 1 } });
  });
});

describe('connection', () => {
  it.each(['create_purchase', 'create_event'])('stays out of the body of %s', async (action) => {
    sendRequest.mockResolvedValue({ status: 201, headers: {}, body: { ok: true } });

    await runAction({ action, propsValue: { email: EMAIL } });

    const body = JSON.stringify(sendRequest.mock.calls[0][0].body);
    expect(body).toBe(`{"site_slug":"my-site","data":{"email":"${EMAIL}"}}`);
    expect(body).not.toContain('key-1');
  });
});

describe('items of a purchase or an event', () => {
  it.each(['create_purchase', 'create_event'])('%s leaves out only an empty object', async (action) => {
    sendRequest.mockResolvedValue({ status: 201, headers: {}, body: { ok: true } });
    const untouched = { email: EMAIL, subtotal: 0, custom_properties: {}, sharing_channels: [], coupon_codes: [] };
    const items = [{ price: 0, quantity: 1, product_id: 'SKU1', custom: {} }];

    await runAction({ action, propsValue: { ...untouched, items: {} } });
    await runAction({ action, propsValue: { ...untouched, items } });
    await runAction({ action, propsValue: { ...untouched, custom_properties: { auth: 'x', items: {} }, items: [] } });

    expect(sendRequest.mock.calls.map(([request]) => request.body.data)).toStrictEqual([
      untouched,
      { ...untouched, items },
      { ...untouched, custom_properties: { auth: 'x', items: {} }, items: [] },
    ]);
  });
});

describe('input that must not reach Talkable', () => {
  it.each([
    ['update-referral-status', { origin_slug: '42' }, 'Status must be'],
    ['update-referral-status', { origin_slug: '42', status: null }, 'Status must be'],
    ['update-referral-status', { origin_slug: '42', status: '' }, 'Status must be'],
    ['create_purchases_batch', {}, 'Purchases must be a JSON array'],
    ['create_purchases_batch', { purchases: {} }, 'Purchases must be a JSON array'],
    ['create_events_batch', {}, 'Events must be a JSON array'],
    ['create_events_batch', { events: {} }, 'Events must be a JSON array'],
    ['find_person', { email: EMAIL }, 'Scope must be'],
    ['find_person', { email: EMAIL, scope: null }, 'Scope must be'],
    ['find_person', { email: EMAIL, scope: '/store_credit_transactions' }, 'Scope must be'],
    ['find_person', { email: EMAIL, scope: 'rewards' }, 'Scope must be'],
    ['update_person', { first_name: 'Ann' }, 'is not a valid email'],
    ['unsubscribe_person', { email: null }, 'is not a valid email'],
  ])('%s with %j', async (action, propsValue, message) => {
    await expect(runAction({ action, propsValue })).rejects.toThrow(message);
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

it('claim-offer keeps the emails out of an HTTP error', async () => {
  sendRequest.mockResolvedValue({ status: 200, headers: {}, body: {} });

  await runAction({ action: 'claim-offer', propsValue: { advocate_email: EMAIL, friend_email: EMAIL, campaign_tag: 'invite' } });

  expect(sendRequest.mock.calls[0][0].redactBodyInErrors).toBe(true);
});

function existingActions(): { name: string; props: InputPropertyMap }[] {
  return Object.values(talkable.actions()).filter((action) => action.name !== 'custom_api_call');
}

function dropdownValues({ action, prop }: { action: string; prop: string }): unknown[] {
  const property = talkable.actions()[action].props[prop];
  if (property.type !== 'STATIC_DROPDOWN') {
    throw new Error(`${action}.${prop} is not a static dropdown`);
  }
  return property.options.options.map((option: { value: unknown }) => option.value);
}

function runAction({ action, propsValue }: { action: string; propsValue: Record<string, unknown> }): Promise<unknown> {
  const target = talkable.actions()[action];
  const auth = { type: 'CUSTOM_AUTH', props: { site: 'my-site', api_key: 'key-1' } };
  const context = createMockActionContext<InputPropertyMap>({ propsValue: { ...propsValue, auth } });
  return Reflect.apply(target.run, target, [{ ...context, auth }]);
}

function requestCases(): RequestCase[] {
  const site_slug = 'my-site';
  const queryParams = { site_slug };
  const purchase = { email: EMAIL, order_number: '42', subtotal: 10, currency_iso_code: 'EUR' };
  const event = { email: EMAIL, event_category: 'signup', event_number: '42', subtotal: 0, currency_iso_code: 'EUR' };
  const personFields = { first_name: 'Ann', gated_param_subscribed: 'true' };
  return [
    ...[
      ['/', ''],
      ['', ''],
      ['/referrals_as_advocate', '/referrals_as_advocate'],
      ['/referrals_as_friend', '/referrals_as_friend'],
      ['/rewards', '/rewards'],
      ['/shares_by', '/shares_by'],
      ['/personal_data', '/personal_data'],
    ].map(([scope, suffix]) => ({
      action: 'find_person',
      propsValue: { email: EMAIL, scope },
      method: 'GET',
      path: `/people/${ENCODED}${suffix}`,
      queryParams,
    })),
    { action: 'find_coupon', propsValue: { code: EMAIL }, method: 'GET', path: `/coupons/${ENCODED}`, queryParams },
    {
      action: 'get_loyalty_redeem_actions',
      propsValue: { person_email: EMAIL },
      method: 'GET',
      path: `/loyalty/members/${ENCODED}/redeem_actions`,
      queryParams,
    },
    {
      action: 'update_person',
      propsValue: { email: EMAIL, ...personFields },
      method: 'PUT',
      path: `/people/${ENCODED}`,
      body: { site_slug, data: personFields },
    },
    {
      action: 'anonymize_person',
      propsValue: { email: EMAIL },
      method: 'POST',
      path: `/people/${ENCODED}/anonymize`,
      body: { site_slug },
    },
    {
      action: 'unsubscribe_person',
      propsValue: { email: EMAIL },
      method: 'POST',
      path: `/people/${ENCODED}/unsubscribe`,
      body: { site_slug },
    },
    {
      action: 'update-referral-status',
      propsValue: { origin_slug: EMAIL, status: 'approved' },
      method: 'PUT',
      path: `/origins/${ENCODED}/referral`,
      body: { site_slug, data: { status: 'approved' } },
    },
    {
      action: 'update-referral-status',
      propsValue: { origin_slug: 'signup:42', status: 'voided' },
      method: 'PUT',
      path: '/origins/signup%3A42/referral',
      body: { site_slug, data: { status: 'voided' } },
    },
    {
      action: 'create_events_batch',
      propsValue: { events: [] },
      method: 'POST',
      path: '/origins/batch/events',
      body: { site_slug, data: [], create_offers: undefined },
    },
    {
      action: 'refund',
      propsValue: { origin_slug: 'signup:4/2', refund_subtotal: 5 },
      method: 'POST',
      path: '/origins/signup%3A4%2F2/refund',
      body: { site_slug, data: { refund_subtotal: 5 } },
    },
    {
      action: 'create_purchase',
      propsValue: purchase,
      method: 'POST',
      path: '/origins/purchase',
      body: { site_slug, data: { email: EMAIL, order_number: '42', subtotal: 10, currency_iso_code: 'EUR' } },
    },
    {
      action: 'create_event',
      propsValue: event,
      method: 'POST',
      path: '/origins/event',
      body: { site_slug, data: { email: EMAIL, event_category: 'signup', event_number: '42', subtotal: 0, currency_iso_code: 'EUR' } },
    },
    {
      action: 'create_purchases_batch',
      propsValue: { purchases: [purchase], create_offers: true },
      method: 'POST',
      path: '/origins/batch/purchases',
      body: { site_slug, data: [purchase], create_offers: true },
    },
    {
      action: 'create_events_batch',
      propsValue: { events: [event], create_offers: false },
      method: 'POST',
      path: '/origins/batch/events',
      body: { site_slug, data: [event], create_offers: false },
    },
    {
      action: 'claim-offer',
      propsValue: { advocate_email: EMAIL, friend_email: 'friend@x.com', campaign_tag: 'invite' },
      method: 'POST',
      path: '/offer_claims',
      body: { site_slug, advocate_email: EMAIL, friend_email: 'friend@x.com', campaign_tag: 'invite' },
    },
  ];
}

const EMAIL = 'a+b/c@x.com';
const ENCODED = 'a%2Bb%2Fc%40x.com';

const EXISTING_ACTIONS = {
  find_person: {
    email: 'SHORT_TEXT required',
    scope: 'STATIC_DROPDOWN required',
  },
  find_coupon: {
    code: 'SHORT_TEXT required',
  },
  update_person: {
    email: 'SHORT_TEXT required',
    first_name: 'SHORT_TEXT',
    last_name: 'SHORT_TEXT',
    phone_number: 'SHORT_TEXT',
    username: 'SHORT_TEXT',
    customer_id: 'NUMBER',
    custom_properties: 'OBJECT',
    gated_param_subscribed: 'STATIC_DROPDOWN',
    unsubscribed: 'STATIC_DROPDOWN',
    unsubscribed_at: 'DATE_TIME',
  },
  anonymize_person: {
    email: 'SHORT_TEXT required',
  },
  unsubscribe_person: {
    email: 'SHORT_TEXT required',
  },
  create_purchase: {
    email: 'SHORT_TEXT required',
    order_number: 'SHORT_TEXT required',
    subtotal: 'NUMBER required',
    first_name: 'SHORT_TEXT',
    last_name: 'SHORT_TEXT',
    username: 'SHORT_TEXT',
    customer_id: 'SHORT_TEXT',
    custom_properties: 'OBJECT',
    phone_number: 'SHORT_TEXT',
    campaign_tags: 'SHORT_TEXT',
    sharing_channels: 'ARRAY',
    ip_address: 'SHORT_TEXT',
    uuid: 'SHORT_TEXT',
    created_at: 'SHORT_TEXT',
    traffic_source: 'SHORT_TEXT',
    coupon_codes: 'ARRAY',
    currency_iso_code: 'SHORT_TEXT',
    custom_field: 'SHORT_TEXT',
    shipping_address: 'SHORT_TEXT',
    shipping_zip: 'SHORT_TEXT',
    items: 'JSON',
  },
  create_purchases_batch: {
    create_offers: 'CHECKBOX',
    purchases: 'JSON',
  },
  create_event: {
    email: 'SHORT_TEXT required',
    event_category: 'SHORT_TEXT required',
    event_number: 'SHORT_TEXT required',
    subtotal: 'NUMBER required',
    first_name: 'SHORT_TEXT',
    last_name: 'SHORT_TEXT',
    username: 'SHORT_TEXT',
    customer_id: 'SHORT_TEXT',
    custom_properties: 'OBJECT',
    phone_number: 'SHORT_TEXT',
    campaign_tags: 'SHORT_TEXT',
    sharing_channels: 'ARRAY',
    ip_address: 'SHORT_TEXT',
    uuid: 'SHORT_TEXT',
    created_at: 'SHORT_TEXT',
    traffic_source: 'SHORT_TEXT',
    coupon_codes: 'ARRAY',
    currency_iso_code: 'SHORT_TEXT',
    custom_field: 'SHORT_TEXT',
    shipping_address: 'SHORT_TEXT',
    shipping_zip: 'SHORT_TEXT',
    items: 'JSON',
  },
  create_events_batch: {
    create_offers: 'CHECKBOX',
    events: 'JSON',
  },
  refund: {
    origin_slug: 'SHORT_TEXT required',
    refund_subtotal: 'NUMBER',
    refunded_at: 'DATE_TIME',
  },
  get_loyalty_redeem_actions: {
    person_email: 'SHORT_TEXT required',
  },
  'update-referral-status': {
    origin_slug: 'SHORT_TEXT required',
    status: 'STATIC_DROPDOWN required',
  },
  'claim-offer': {
    advocate_email: 'SHORT_TEXT required',
    friend_email: 'SHORT_TEXT required',
    campaign_tag: 'SHORT_TEXT required',
  },
};

type RequestCase = {
  action: string;
  propsValue: Record<string, unknown>;
  method: string;
  path: string;
  queryParams?: Record<string, string>;
  body?: unknown;
};
