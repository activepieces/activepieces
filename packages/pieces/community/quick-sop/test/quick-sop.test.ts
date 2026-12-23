import { createHmac } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { quickSop } from '../src';
import { quickSopWebhook } from '../src/lib/common/webhook';

const auth = { type: AppConnectionType.SECRET_TEXT, secret_text: 'qsk_test' };

function sign({ secret, body, t = Math.floor(Date.now() / 1000) }: { secret: string; body: string; t?: number }) {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}

function memoryStore() {
  const mem = new Map<string, unknown>();
  return {
    put: async (k: string, v: unknown) => {
      mem.set(k, v);
      return v;
    },
    get: async (k: string) => mem.get(k) ?? null,
    delete: async (k: string) => {
      mem.delete(k);
    },
  };
}

function mockApi() {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
    if (req.url.endsWith('/v1/webhooks') && req.method === 'POST') {
      return { status: 200, headers: {}, body: { id: 'wh_1', secret: 'shh' } };
    }
    if (req.url.includes('/v1/check-sheets')) {
      return {
        status: 200,
        headers: {},
        body: { data: [{ id: 'r1', title: 'Fryer clean down', result: 'fail', failedItems: ['Valve', 'Drip tray'] }], next_cursor: null },
      };
    }
    return { status: 200, headers: {}, body: { data: [], next_cursor: null } };
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Quick SOP webhook signature', () => {
  it('accepts a fresh signature and rejects wrong, stale or missing ones', () => {
    const body = '{"a":1}';
    expect(quickSopWebhook.verifySignature({ secret: 's', body, header: sign({ secret: 's', body }) })).toBe(true);
    expect(quickSopWebhook.verifySignature({ secret: 's', body, header: sign({ secret: 'x', body }) })).toBe(false);
    expect(quickSopWebhook.verifySignature({ secret: 's', body, header: sign({ secret: 's', body, t: 1000 }) })).toBe(false);
    expect(quickSopWebhook.verifySignature({ secret: 's', body, header: undefined })).toBe(false);
  });
});

describe('Quick SOP piece', () => {
  it('has 13 actions and 12 triggers', () => {
    const meta = quickSop.metadata();
    expect(Object.keys(meta.actions)).toHaveLength(13);
    expect(Object.keys(meta.triggers)).toHaveLength(12);
  });

  it('subscribes, delivers a verified enriched event, ignores bad ones and unsubscribes', async () => {
    const api = mockApi();
    const trigger = quickSop.getTrigger('check_sheet_failed');
    if (!trigger) throw new Error('missing trigger');
    const store = memoryStore();
    const base = { auth, store, webhookUrl: 'https://cloud.activepieces.com/api/v1/webhooks/abc', propsValue: {} };
    await trigger.onEnable(Object.assign({}, base) as never);
    expect(api.mock.calls[0][0].body).toEqual({ url: base.webhookUrl, events: ['check_sheet.failed'] });
    expect(api.mock.calls[0][0].headers).toEqual({ Authorization: 'Bearer qsk_test' });

    const raw = JSON.stringify({ id: 'evt_1', type: 'check_sheet.failed', workspaceId: 'w', createdAt: 'x', data: { runId: 'r1', sopId: 'd1' } });
    const run = (rawBody: string, header: string) =>
      trigger.run(Object.assign({}, base, { payload: { body: JSON.parse(rawBody), rawBody, headers: { 'Quick-Sop-Signature': header }, queryParams: {} } }) as never);

    const out = await run(raw, sign({ secret: 'shh', body: raw }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ eventId: 'evt_1', title: 'Fryer clean down', failedItems: 'Valve; Drip tray' });
    expect(await run(raw, sign({ secret: 'nope', body: raw }))).toEqual([]);
    const ping = JSON.stringify({ id: 'e', type: 'ping', workspaceId: 'w', createdAt: 'x', data: {} });
    expect(await run(ping, sign({ secret: 'shh', body: ping }))).toEqual([]);

    api.mockClear();
    await trigger.onDisable(Object.assign({}, base) as never);
    expect(api.mock.calls[0][0].method).toBe('DELETE');
    expect(api.mock.calls[0][0].url).toBe('https://app.quicksophq.com/v1/webhooks/wh_1');
  });

  it('builds assign and raise requests without empty fields', async () => {
    const api = mockApi();
    const assign = quickSop.getAction('assign_sop');
    const raise = quickSop.getAction('raise_corrective_action');
    if (!assign || !raise) throw new Error('missing action');
    await assign.run({ auth, propsValue: { sopId: 'd1', kind: 'everyone', value: 'ignored' } } as never);
    expect(api.mock.calls[0][0].body).toEqual({ sopId: 'd1', targets: [{ kind: 'everyone', value: null }] });
    await raise.run({ auth, propsValue: { title: 'Leak', detail: '', severity: 'high' } } as never);
    expect(api.mock.calls[1][0].body).toEqual({ title: 'Leak', severity: 'high' });
  });
});
