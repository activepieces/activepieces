import { createHmac } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listSubscriptions } from '../src/lib/actions/records';
import { findCustomer } from '../src/lib/actions/customers';
import { submitMetering } from '../src/lib/actions/submit-metering';
import { getAccessToken } from '../src/lib/common';
import { isValidSignature, newSubscription } from '../src/lib/triggers/marketplace-events';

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
    expect(await getAccessToken(props)).toBe('at_1');
    const request = sendRequest.mock.calls[0][0];
    expect(request.url).toBe('https://api.test/oauth/token');
    expect(request.body.grant_type).toBe('client_credentials');
    expect(request.body.scope.split(' ')).toContain('write:metering');
  });
});

describe('actions', () => {
  it('List Subscriptions follows nextCursor until the limit', async () => {
    sendRequest
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ items: [{ id: 'a' }, { id: 'b' }], nextCursor: 'c2' }))
      .mockResolvedValueOnce(tokenResponse)
      .mockResolvedValueOnce(ok({ items: [{ id: 'c' }, { id: 'd' }], nextCursor: 'c3' }));
    const result = (await listSubscriptions.run(ctx({ limit: 3 }))) as { id: string }[];
    expect(result.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(sendRequest.mock.calls[3][0].queryParams).toEqual({ limit: '1', cursor: 'c2' });
  });

  it('Submit Metering sends one usage row with whole units', async () => {
    sendRequest.mockResolvedValueOnce(tokenResponse).mockResolvedValueOnce(ok({ id: 'met_1' }));
    await submitMetering.run(
      ctx({ customerId: 'cus_1', dimension: 'api_calls', units: 42.7, reportingDate: '2026-12-09T10:00:00.000Z' }),
    );
    expect(sendRequest.mock.calls[1][0].body).toEqual({
      details: {
        customer: { id: 'cus_1' },
        reportingDate: '2026-12-09T10:00:00.000Z',
        usages: [{ apiKey: 'api_calls', units: 42 }],
      },
    });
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const runCtx = (signature: string, payloadBody: unknown = body): any => ({
    auth: { props },
    store: { get: async () => ({ id: 'wh_1', secret: 'shh' }) },
    payload: { body: payloadBody, rawBody: raw, headers: { 'x-automatum-signature': signature } },
  });

  it('accepts the right HMAC and rejects others', () => {
    expect(isValidSignature(raw, 'shh', sign('shh'))).toBe(true);
    expect(isValidSignature(raw, 'shh', sign('other'))).toBe(false);
    expect(isValidSignature(raw, 'shh', undefined)).toBe(false);
  });

  it('a signed event starts the flow', async () => {
    expect(await newSubscription.run(runCtx(sign('shh')))).toEqual([body]);
  });

  it('an unsigned call is ignored', async () => {
    expect(await newSubscription.run(runCtx('sha256=bad'))).toEqual([]);
  });

  it('an event of another type is ignored', async () => {
    const other = { ...body, type: 'metering.failed' };
    expect(await newSubscription.run(runCtx(sign('shh'), other))).toEqual([]);
  });
});
