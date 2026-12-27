import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chargebee } from '../src/index';

function mockResponse({ body }: { body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

async function runAction({ name, propsValue }: { name: string; propsValue: Record<string, unknown> }) {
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
    Reflect.apply(runFn, action, [
      { ...base, propsValue, auth: { props: { site: 'acme-test', api_key: 'key_123' } } },
    ])
  );
}

function sentRequest(spy: ReturnType<typeof mockResponse>) {
  const request = spy.mock.calls[0][0];
  return { method: request.method, url: request.url, body: request.body, redact: request.redactBodyInErrors };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const base = 'https://acme-test.chargebee.com/api/v2';

describe('extra actions', () => {
  it('registers the new actions with outputSchema and aiMetadata', () => {
    for (const name of [
      'pause_subscription',
      'resume_subscription',
      'update_subscription_item',
      'add_charge_to_subscription',
      'list_transactions',
      'get_transaction',
    ]) {
      const action = chargebee.getAction(name);
      expect(action?.outputSchema).toBeDefined();
      expect(action?.aiMetadata?.description).toBeTruthy();
    }
  });

  it('pauses immediately without blank optional fields', async () => {
    const spy = mockResponse({ body: { subscription: { id: 'sub 1' } } });
    await runAction({ name: 'pause_subscription', propsValue: { subscription_id: ' sub 1 ', pause_option: 'immediately', resume_date: '' } });
    expect(sentRequest(spy)).toEqual({
      method: HttpMethod.POST,
      url: `${base}/subscriptions/sub%201/pause`,
      body: 'pause_option=immediately',
      redact: true,
    });
  });

  it('rejects a resume date with the billing-cycles option before calling Chargebee', async () => {
    const spy = mockResponse({ body: {} });
    await expect(
      runAction({
        name: 'pause_subscription',
        propsValue: { subscription_id: 's1', pause_option: 'billing_cycles', skip_billing_cycles: 2, resume_date: '2027-06-15T00:00:00Z' },
      })
    ).rejects.toThrow('Resume Date cannot be used');
    expect(spy).not.toHaveBeenCalled();
  });

  it('pauses on a date and requires the date', async () => {
    const spy = mockResponse({ body: {} });
    await runAction({
      name: 'pause_subscription',
      propsValue: { subscription_id: 's1', pause_option: 'specific_date', pause_date: '2027-01-01T00:00:00Z', resume_date: '2027-02-01T00:00:00Z' },
    });
    expect(sentRequest(spy).body).toBe('pause_option=specific_date&pause_date=1798761600&resume_date=1801440000');
    await expect(
      runAction({ name: 'pause_subscription', propsValue: { subscription_id: 's1', pause_option: 'specific_date' } })
    ).rejects.toThrow('Pause Date is required');
    await expect(
      runAction({ name: 'pause_subscription', propsValue: { subscription_id: 's1', pause_option: 'billing_cycles', skip_billing_cycles: 0 } })
    ).rejects.toThrow('Billing Cycles to Skip');
  });

  it('rejects a Unix-seconds timestamp the engine turned into a 1970 date, before any request', async () => {
    const spy = mockResponse({ body: {} });
    await expect(
      runAction({
        name: 'pause_subscription',
        propsValue: { subscription_id: 's1', pause_option: 'specific_date', pause_date: '1970-01-21T17:21:07.864Z' },
      })
    ).rejects.toThrow('multiply it by 1000');
    expect(spy).not.toHaveBeenCalled();
  });

  it('pauses for billing cycles and validates the count before any request', async () => {
    const spy = mockResponse({ body: {} });
    await runAction({ name: 'pause_subscription', propsValue: { subscription_id: 's1', pause_option: 'billing_cycles', skip_billing_cycles: 2 } });
    expect(sentRequest(spy).body).toBe('pause_option=billing_cycles&skip_billing_cycles=2');
    spy.mockClear();
    for (const skip_billing_cycles of [undefined, 0, 1.5]) {
      await expect(
        runAction({ name: 'pause_subscription', propsValue: { subscription_id: 's1', pause_option: 'billing_cycles', skip_billing_cycles } })
      ).rejects.toThrow('Billing Cycles to Skip must be a whole number of at least 1.');
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('resumes on a specific date and requires the date before any request', async () => {
    const spy = mockResponse({ body: {} });
    await expect(
      runAction({ name: 'resume_subscription', propsValue: { subscription_id: 's1', resume_option: 'specific_date' } })
    ).rejects.toThrow('Resume Date is required when the option is "On a Specific Date".');
    expect(spy).not.toHaveBeenCalled();
    await runAction({ name: 'resume_subscription', propsValue: { subscription_id: 's1', resume_option: 'specific_date', resume_date: '2027-01-01T00:00:00Z' } });
    expect(sentRequest(spy).body).toBe('resume_option=specific_date&resume_date=1798761600');
  });

  it('resumes', async () => {
    const spy = mockResponse({ body: {} });
    await runAction({ name: 'resume_subscription', propsValue: { subscription_id: 's1', resume_option: 'immediately' } });
    expect(sentRequest(spy).url).toBe(`${base}/subscriptions/s1/resume`);
    expect(sentRequest(spy).body).toBe('resume_option=immediately');
  });

  it('updates one subscription item and only sends set flags', async () => {
    const spy = mockResponse({ body: {} });
    await runAction({
      name: 'update_subscription_item',
      propsValue: { subscription_id: 's1', item_price_id: ' pro-USD ', quantity: 3, prorate: 'no', invoice_immediately: '' },
    });
    expect(sentRequest(spy).url).toBe(`${base}/subscriptions/s1/update_for_items`);
    expect(sentRequest(spy).body).toBe(
      'reactivate=false&subscription_items[item_price_id][0]=pro-USD&subscription_items[quantity][0]=3&prorate=false'
    );
    await expect(
      runAction({ name: 'update_subscription_item', propsValue: { subscription_id: 's1', item_price_id: 'p', quantity: 1.5 } })
    ).rejects.toThrow('Quantity');
  });

  it('creates a one-time charge invoice', async () => {
    const spy = mockResponse({ body: { invoice: { id: 'inv_1' } } });
    await runAction({
      name: 'add_charge_to_subscription',
      propsValue: { subscription_id: 's1', amount: 1000, description: ' Setup fee ' },
    });
    expect(sentRequest(spy).url).toBe(`${base}/invoices/create_for_charge_items_and_charges`);
    expect(sentRequest(spy).body).toBe('subscription_id=s1&charges[amount][0]=1000&charges[description][0]=Setup%20fee');
    await expect(
      runAction({ name: 'add_charge_to_subscription', propsValue: { subscription_id: 's1', amount: 0, description: 'x' } })
    ).rejects.toThrow('Amount');
  });

  it('lists transactions with filters and next_offset', async () => {
    const spy = mockResponse({ body: { list: [{ transaction: { id: 'txn_1' } }], next_offset: '["1","2"]' } });
    const result = await runAction({
      name: 'list_transactions',
      propsValue: { customer_id: 'c1', subscription_id: '', status: 'success', limit: 10 },
    });
    expect(result).toEqual({ items: [{ id: 'txn_1' }], next_offset: '["1","2"]' });
    expect(sentRequest(spy).url).toBe(
      `${base}/transactions?limit=10&customer_id[is]=c1&status[is]=success&sort_by[desc]=date`
    );
  });

  it('throws on unexpected list shape and bad limit', async () => {
    mockResponse({ body: { transactions: [] } });
    await expect(runAction({ name: 'list_transactions', propsValue: {} })).rejects.toThrow('unexpected response');
    await expect(runAction({ name: 'list_transactions', propsValue: { limit: 101 } })).rejects.toThrow('Limit');
  });

  it('gets a transaction by encoded id', async () => {
    const spy = mockResponse({ body: { transaction: { id: 'a/b' } } });
    await runAction({ name: 'get_transaction', propsValue: { transaction_id: ' a/b ' } });
    expect(sentRequest(spy)).toEqual({ method: HttpMethod.GET, url: `${base}/transactions/a%2Fb`, body: undefined, redact: true });
  });
});

describe('update_subscription_item flags', () => {
  it('accepts mapped booleans and refuses other values', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { subscription: { id: 's1' } } });
    await runAction({ name: 'update_subscription_item', propsValue: { subscription_id: 's1', item_price_id: 'p', end_of_term: true, prorate: 'false' } });
    const body = String(send.mock.calls[0][0].body);
    expect(body).toContain('change_option=end_of_term');
    expect(body).toContain('prorate=false');
    await expect(runAction({ name: 'update_subscription_item', propsValue: { subscription_id: 's1', item_price_id: 'p', prorate: 'maybe' } })).rejects.toThrow('Prorate must be Yes or No.');
  });
});
