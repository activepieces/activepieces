import { createHmac } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listSubscriptions } from '../src/lib/actions/records';
import { findCustomer } from '../src/lib/actions/customers';
import { submitMetering } from '../src/lib/actions/submit-metering';
import { getAccessToken } from '../src/lib/common';
import { isValidSignature, newSubscription } from '../src/lib/triggers/marketplace-events';
import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: {
      sendRequest: (...args: unknown[]) => sendRequest(...args),
    },
  };
});

const props = { clientId: 'cid', clientSecret: 'secret', apiUrl: 'https://api.test/' };
const ok = (data: unknown) => ({ status: 200, headers: {}, body: { code: 200, success: true, data } });
const tokenResponse = ok({ access_token: 'at_1', expires_in: 3600 });

// Minimal action context: the actions read only `auth.props` and `propsValue`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (propsValue: Record<string, unknown>) => ({ auth: { props }, propsValue }) as any;

beforeEach(() => sendRequest.mockReset());

describe('auth', () => {
  it('asks for every scope and unwraps the token', async () => {
    sendRequest.mockResolvedValueOnce(tokenResponse);
    expect(await getAccessToken({ props })).toBe('at_1');
    const request = sendRequest.mock.calls[0][0];
    expect(request.url).toBe('https://api.test/oauth/token');
    expect(request.body.grant_type).toBe('client_credentials');
    expect(request.body.scope.split(' ')).toEqual(
      expect.arrayContaining(['write:metering', 'read:webhooks', 'write:webhooks'])
    );
  });
});

describe('platform token', () => {
  it('uses the token the platform passes, and gets a new one after a 401', async () => {
    const { HttpError } = await import('@activepieces/pieces-common');
    const unauthorized = new HttpError({}, { status: 401, responseBody: { success: false } } as never);
    sendRequest
      .mockResolvedValueOnce(ok([]))
      .mockRejectedValueOnce(unauthorized)
      .mockResolvedValueOnce(ok({ access_token: 'at_2', expires_in: 3600 }))
      .mockResolvedValueOnce(ok([]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const withToken = (term: string): any => ({ auth: { props, access_token: 'platform_tok' }, propsValue: { term } });
    await findCustomer.run(withToken('x'));
    expect(sendRequest.mock.calls[0][0].headers.Authorization).toBe('Bearer platform_tok');
    await findCustomer.run(withToken('x'));
    expect(sendRequest.mock.calls.filter(([r]) => r.url.endsWith('/oauth/token'))).toHaveLength(1);
    expect(sendRequest.mock.calls[3][0].headers.Authorization).toBe('Bearer at_2');
  });
});

describe('API URL and pagination limits', () => {
  it('rejects an API URL that is not https', async () => {
    const { baseUrl } = await import('../src/lib/common');
    expect(() => baseUrl({ ...props, apiUrl: 'http://api.test' })).toThrow(/https/);
    expect(baseUrl({ ...props, apiUrl: '' })).toBe('https://api.automatum.io');
  });

  it('listAll returns nothing for a limit below 1 and stops on a repeated cursor', async () => {
    const { listAll } = await import('../src/lib/common');
    expect(await listAll({ props }, '/api/v1/customers', 0)).toEqual([]);
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ items: [{ id: 'a' }], nextCursor: 'same' }))
      .mockResolvedValueOnce(ok({ items: [{ id: 'b' }], nextCursor: 'same' }));
    const out = await listAll({ props }, '/api/v1/customers');
    expect(out.map((r) => r['id'])).toEqual(['a', 'b']);
    expect(sendRequest).toHaveBeenCalledTimes(3);
  });
});

describe('actions', () => {
  it('List Subscriptions follows nextCursor until the limit', async () => {
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ items: [{ id: 'a' }, { id: 'b' }], nextCursor: 'c2' }))
      .mockResolvedValueOnce(ok({ items: [{ id: 'c' }, { id: 'd' }], nextCursor: 'c3' }));
    const result = (await listSubscriptions.run(ctx({ limit: 3 }))) as { id: string }[];
    expect(result.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(sendRequest.mock.calls[2][0].queryParams).toEqual({ limit: '1', cursor: 'c2' });
    // One token for the whole list, not one per page.
    expect(sendRequest.mock.calls.filter(([r]) => r.url.endsWith('/oauth/token'))).toHaveLength(1);
  });

  it('Submit Metering sends the vendor, the units and the idempotency key', async () => {
    sendRequest.mockResolvedValueOnce(tokenResponse).mockResolvedValueOnce(ok({ id: 'met_1' }));
    await submitMetering.run(
      ctx({
        customerId: 'cus_1',
        marketplace: 'azure',
        planId: 'plan_pro',
        dimension: 'api_calls',
        units: 42.5,
        incrementId: 'use_1',
        reportingDate: '2026-12-09T10:00:00.000Z',
        licenseArn: 'arn:aws:left-over',
      }),
    );
    expect(sendRequest.mock.calls[1][0].body).toEqual({
      vendor: 'azure',
      incrementId: 'use_1',
      details: {
        customer: { id: 'cus_1' },
        reportingDate: '2026-12-09T10:00:00.000Z',
        usages: [{ apiKey: 'api_calls', units: 42.5, planId: 'plan_pro' }],
      },
    });
  });

  it('Submit Metering rejects fractional units for AWS before calling the API', async () => {
    await expect(
      submitMetering.run(ctx({ customerId: 'cus_1', marketplace: 'aws', dimension: 'api_calls', units: 1.5 })),
    ).rejects.toThrow('whole number');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('Submit Metering needs the plan ID for Azure and a usage time with an idempotency key', async () => {
    await expect(
      submitMetering.run(ctx({ customerId: 'c', marketplace: 'azure', dimension: 'd', units: 1 })),
    ).rejects.toThrow('Plan ID');
    await expect(
      submitMetering.run(ctx({ customerId: 'c', marketplace: 'aws', dimension: 'd', units: 1, incrementId: 'k' })),
    ).rejects.toThrow('Usage Time');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('Submit Metering rejects invalid units and a blank Azure plan ID', async () => {
    await expect(
      submitMetering.run(ctx({ customerId: 'c', marketplace: 'azure', planId: 'p', dimension: 'd', units: -1 })),
    ).rejects.toThrow('0 or more');
    await expect(
      submitMetering.run(ctx({ customerId: 'c', marketplace: 'azure', planId: '  ', dimension: 'd', units: 1 })),
    ).rejects.toThrow('Plan ID');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('API errors do not put request bodies in the error', async () => {
    sendRequest.mockResolvedValueOnce(tokenResponse).mockResolvedValueOnce(ok([]));
    await findCustomer.run(ctx({ term: 'x' }));
    expect(sendRequest.mock.calls.every(([request]) => request.redactBodyInErrors === true)).toBe(true);
  });

  it('Find Customer matches email without case', async () => {
    sendRequest.mockResolvedValueOnce(tokenResponse).mockResolvedValueOnce(
      ok({
        items: [
          { id: 'c1', details: { contacts: [{ email: 'Buyer@Example.com' }] } },
          { id: 'c2', details: { contacts: [{ email: 'other@example.com' }] } },
        ],
      }),
    );
    const result = (await findCustomer.run(ctx({ term: 'buyer@example.com' }))) as { id: string }[];
    expect(result.map((c) => c.id)).toEqual(['c1']);
  });

  it('an error envelope becomes an error with the API message', async () => {
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { success: false, message: 'Customer not found' } });
    await expect(findCustomer.run(ctx({ term: 'x' }))).rejects.toThrow('Customer not found');
  });
});

describe('trigger', () => {
  const body = { id: 'evt_1', type: 'entitlement.created', data: { id: 'ent_1' } };
  const raw = JSON.stringify(body);
  const sign = (secret: string) => `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;

  // A store that starts with the saved webhook, unless `withWebhook` is false.
  const makeStore = (withWebhook = true) => {
    const data = new Map<string, unknown>(withWebhook ? [['automatum_webhook', { id: 'wh_1', secret: 'shh' }]] : []);
    return {
      get: async (key: string) => data.get(key) ?? null,
      put: async (key: string, value: unknown) => void data.set(key, value),
      delete: async (key: string) => void data.delete(key),
    };
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const runCtx = (signature: string, payloadBody: unknown = body, store = makeStore()): any => ({
    auth: { props },
    store,
    payload: { body: payloadBody, rawBody: JSON.stringify(payloadBody), headers: { 'x-automatum-signature': signature } },
  });

  it('accepts the right HMAC and rejects others', () => {
    expect(isValidSignature(raw, 'shh', sign('shh'))).toBe(true);
    expect(isValidSignature(raw, 'shh', sign('other'))).toBe(false);
    expect(isValidSignature(raw, 'shh', undefined)).toBe(false);
  });

  it('a signed event starts the flow', async () => {
    expect(await newSubscription.run(runCtx(sign('shh')))).toEqual([{ ...body, [DEDUPE_KEY_PROPERTY]: 'automatum:evt_1' }]);
  });

  it('an unsigned call is ignored', async () => {
    expect(await newSubscription.run(runCtx('sha256=bad'))).toEqual([]);
  });

  it('a call is ignored when no signing secret is saved', async () => {
    expect(await newSubscription.run(runCtx(sign('shh'), body, makeStore(false)))).toEqual([]);
  });

  it('a retried delivery keeps the same dedupe key and is never dropped by the piece', async () => {
    const store = makeStore();
    const first = await newSubscription.run(runCtx(sign('shh'), body, store));
    const retry = await newSubscription.run(runCtx(sign('shh'), body, store));
    // The platform drops the duplicate by key; the piece must not lose a retry itself.
    expect(retry).toEqual(first);
    expect(first[0]).toMatchObject({ [DEDUPE_KEY_PROPERTY]: 'automatum:evt_1' });
  });

  it('test() returns the newest three records first', async () => {
    const records = ['2026-01-01', '2026-03-01', '2026-02-01', '2026-04-01'].map((d, i) => ({ id: `e${i}`, createdAt: `${d}T00:00:00Z` }));
    sendRequest.mockResolvedValueOnce(tokenResponse).mockResolvedValueOnce(ok({ items: records, nextCursor: null }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out = await newSubscription.test({ auth: { props }, store: makeStore() } as any);
    expect(out.map((e: { data: { id: unknown } }) => e.data.id)).toEqual(['e3', 'e1', 'e2']);
    // Live-shaped: the event id is not the entitlement id, and data has only webhook fields.
    expect(out[0].id).toBe('evt_test_e3');
    expect(Object.keys(out[0].data).sort()).toEqual(
      ['agreementId', 'customerId', 'details', 'id', 'licenseArn', 'listingId', 'offerId'].sort(),
    );
  });

  it('an event of another type is ignored', async () => {
    const other = { ...body, type: 'metering.failed' };
    const signature = `sha256=${createHmac('sha256', 'shh').update(JSON.stringify(other)).digest('hex')}`;
    expect(await newSubscription.run(runCtx(signature, other))).toEqual([]);
  });

  it('verifies the signature over the exact raw body, not a re-serialized one', async () => {
    const rawWithSpaces = '{ "id": "evt_1", "type": "entitlement.created", "data": { "id": "ent_1" } }';
    const signature = `sha256=${createHmac('sha256', 'shh').update(rawWithSpaces).digest('hex')}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx: any = {
      auth: { props },
      store: makeStore(),
      payload: { body, rawBody: rawWithSpaces, headers: { 'x-automatum-signature': signature } },
    };
    expect(await newSubscription.run(ctx)).toHaveLength(1);
  });

  it('ignores a signed call with an empty body', async () => {
    const signature = `sha256=${createHmac('sha256', 'shh').update('null').digest('hex')}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx: any = { auth: { props }, store: makeStore(), payload: { body: null, rawBody: 'null', headers: { 'x-automatum-signature': signature } } };
    expect(await newSubscription.run(ctx)).toEqual([]);
  });

  it('onEnable removes a webhook left by an earlier enable before creating a new one', async () => {
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ id: 'wh_2' }));
    const store = makeStore();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await newSubscription.onEnable({ auth: { props }, store, webhookUrl: 'https://hooks.test/x' } as any);
    const calls = sendRequest.mock.calls.map(([r]) => `${r.method} ${r.url}`);
    expect(calls).toContain('DELETE https://api.test/webhooks/wh_1');
    expect(await store.get('automatum_webhook')).toMatchObject({ id: 'wh_2' });
  });

  it('onDisable succeeds when the webhook is already gone (404)', async () => {
    const { HttpError } = await import('@activepieces/pieces-common');
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockRejectedValueOnce(new HttpError({}, { status: 404, responseBody: { success: false, message: 'Not found' } } as never));
    const store = makeStore();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await newSubscription.onDisable({ auth: { props }, store } as any);
    expect(await store.get('automatum_webhook')).toBeNull();
  });

  it('onEnable deletes the new webhook when saving its state fails', async () => {
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ id: 'wh_9' }))
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok(null));
    const failingStore = { ...makeStore(false), put: async () => Promise.reject(new Error('store down')) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const enableCtx: any = { auth: { props }, webhookUrl: 'https://example.com/hook', store: failingStore };
    await expect(newSubscription.onEnable(enableCtx)).rejects.toThrow('store down');
    expect(sendRequest.mock.calls[3][0]).toMatchObject({ method: 'DELETE', url: 'https://api.test/webhooks/wh_9' });
  });
});
