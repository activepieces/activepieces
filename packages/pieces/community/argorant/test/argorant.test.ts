import { createHmac } from 'crypto';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { argorant } from '../src';
import { argorantAuth } from '../src/lib/auth';
import { conversationId } from '../src/lib/actions/set-reply-status';
import { verifySignature } from '../src/lib/triggers/webhook-trigger';

const auth = { secret_text: 'ag_live_test' };

function ok(body: unknown) {
  return { status: 200, headers: {}, body };
}

function failure({ status, body }: { status: number; body: unknown }) {
  return Object.assign(new Error('http'), { response: { status, body, headers: {} } });
}

function mockSeq(...bodies: unknown[]) {
  const spy = vi.spyOn(httpClient, 'sendRequest');
  for (const b of bodies) {
    if (b instanceof Error) spy.mockRejectedValueOnce(b);
    else spy.mockResolvedValueOnce(ok(b));
  }
  return spy;
}

function run({ name, propsValue = {} }: { name: string; propsValue?: Record<string, unknown> }) {
  const found = argorant.actions()[name];
  if (!found) throw new Error(`missing ${name}`);
  return Reflect.apply(found.run, undefined, [{ auth, propsValue }]);
}

function makeStore() {
  const data = new Map<string, unknown>();
  return {
    put: async (k: string, v: unknown) => {
      data.set(k, v);
      return v;
    },
    get: async (k: string) => data.get(k) ?? null,
    delete: async (k: string) => {
      data.delete(k);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('metadata', () => {
  it('lists the actions and triggers', () => {
    expect(Object.keys(argorant.actions()).sort()).toEqual(
      [
        'add_lead_to_campaign',
        'add_people_to_list',
        'create_list',
        'custom_api_call',
        'enrich',
        'export_list',
        'find_email',
        'get_export',
        'reveal_people',
        'search_people',
        'set_reply_status',
        'verify_email',
      ].sort()
    );
    expect(Object.keys(argorant.triggers()).length).toBe(14);
    for (const t of Object.values(argorant.triggers())) {
      expect(t.sampleData, t.name).toBeTruthy();
    }
  });
});

describe('auth', () => {
  it('accepts a key that reaches /me and rejects 401', async () => {
    const spy = mockSeq({ email: 'a@b.c' }, failure({ status: 401, body: { error: 'unauthorized' } }));
    const validate = argorantAuth.validate;
    if (!validate) throw new Error('no validate');
    const a = await Reflect.apply(validate, undefined, [{ auth: 'ag_live_good' }]);
    const b = await Reflect.apply(validate, undefined, [{ auth: 'ag_live_bad' }]);
    expect(a.valid).toBe(true);
    expect(b.valid).toBe(false);
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe('https://app.argorant.com/api/v1/me');
    expect(req.headers?.['Authorization']).toBe('Bearer ag_live_good');
  });
});

describe('actions', () => {
  it('search_people sends filters as query params', async () => {
    const spy = mockSeq({ results: [] });
    await run({ name: 'search_people', propsValue: { title: ' CFO ', seniority: ['vp', 'c_suite'], country: 'Germany', limit: 5 } });
    const req = spy.mock.calls[0][0];
    expect(req.method).toBe(HttpMethod.GET);
    expect(req.url).toBe('https://app.argorant.com/api/v1/people/search');
    expect(req.queryParams).toMatchObject({ title: 'CFO', seniority: 'vp,c_suite', country: 'Germany', limit: '5' });
  });

  it('verify_email posts the address', async () => {
    const spy = mockSeq({ email: 'a@acme.com', status: 'valid', deliverable: true });
    const out = await run({ name: 'verify_email', propsValue: { email: ' a@acme.com ' } });
    expect(out).toMatchObject({ status: 'valid' });
    expect(spy.mock.calls[0][0].body).toEqual({ email: 'a@acme.com' });
  });

  it('find_email needs a name', async () => {
    await expect(run({ name: 'find_email', propsValue: { domain: 'acme.com' } })).rejects.toThrow();
    const spy = mockSeq({ status: 'valid', email: 'jane@acme.com' });
    await run({ name: 'find_email', propsValue: { domain: 'acme.com', first_name: 'Jane', last_name: 'Doe' } });
    expect(spy.mock.calls[0][0].body).toEqual({ domain: 'acme.com', first_name: 'Jane', last_name: 'Doe' });
  });

  it('add_lead_to_campaign builds one row', async () => {
    const spy = mockSeq({ added: 1 });
    await run({
      name: 'add_lead_to_campaign',
      propsValue: { campaign_id: 'c1', email: 'jane@acme.com', first_name: 'Jane', company: 'Acme', custom_fields: {} },
    });
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe('https://app.argorant.com/api/v1/campaigns/c1/leads');
    expect(req.body).toEqual({ rows: [{ email: 'jane@acme.com', first_name: 'Jane', company: 'Acme' }], keep_given_address: false });
  });

  it('export_list starts an export', async () => {
    const spy = mockSeq({ job_id: 'j1', status: 'queued' });
    await run({ name: 'export_list', propsValue: { list_id: 42 } });
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe('https://app.argorant.com/api/v1/lists/42/export');
    expect(req.body).toEqual({ exclude_previously_exported: true, include_phones: false });
  });

  it('reveal_people rejects more than 25 ids', async () => {
    const ids = Array.from({ length: 26 }, (_, i) => `r${i}`);
    await expect(run({ name: 'reveal_people', propsValue: { record_ids: ids } })).rejects.toThrow();
  });

  it('set_reply_status builds the conversation id from the trigger fields', async () => {
    expect(conversationId({ campaign_id: 'c1', lead_id: 'l1' })).toBe('native-conversation:lead:c1:l1');
    const spy = mockSeq({ ok: true });
    await run({ name: 'set_reply_status', propsValue: { campaign_id: 'c1', lead_id: 'l1', status: 'positive' } });
    const req = spy.mock.calls[0][0];
    expect(req.url).toBe(
      `https://app.argorant.com/api/v1/inbox/${encodeURIComponent('native-conversation:lead:c1:l1')}/classify`
    );
    expect(req.body).toEqual({ classification: 'positive' });
  });

  it('turns a 402 into a readable error', async () => {
    mockSeq(failure({ status: 402, body: { error: { message: 'plan_required' } } }));
    await expect(run({ name: 'verify_email', propsValue: { email: 'a@acme.com' } })).rejects.toThrow(/plan|credit/i);
  });
});

describe('triggers', () => {
  const trigger = () => argorant.triggers()['new_reply'];

  it('registers and removes the webhook', async () => {
    const store = makeStore();
    const spy = mockSeq({ ok: true, id: 7, secret: 's3cret', events: ['reply.received'] }, { ok: true });
    const ctx = { auth, propsValue: {}, webhookUrl: 'https://hooks.example/abc', store };
    await Reflect.apply(trigger().onEnable, undefined, [ctx]);
    expect(spy.mock.calls[0][0].body).toEqual({ url: 'https://hooks.example/abc', events: ['reply.received'] });
    expect(await store.get('argorant_webhook')).toEqual({ webhookId: 7, secret: 's3cret' });
    await Reflect.apply(trigger().onDisable, undefined, [ctx]);
    expect(spy.mock.calls[1][0].method).toBe(HttpMethod.DELETE);
    expect(spy.mock.calls[1][0].url).toBe('https://app.argorant.com/api/v1/webhooks/7');
    expect(await store.get('argorant_webhook')).toBeNull();
  });

  it('checks the signature and the campaign filter', async () => {
    const store = makeStore();
    await store.put('argorant_webhook', { webhookId: 7, secret: 's3cret' });
    const body = { event: 'reply.received', delivery_id: '1', data: { campaign_id: 'c1', reply_id: 'r1' } };
    const rawBody = JSON.stringify(body);
    const sig = 'sha256=' + createHmac('sha256', 's3cret').update(rawBody).digest('hex');
    const runWith = (headers: Record<string, string>, campaign_id?: string) =>
      Reflect.apply(trigger().run, undefined, [
        { auth, propsValue: { campaign_id }, store, payload: { body, rawBody, headers } },
      ]);
    expect(await runWith({ 'x-argorant-signature': sig })).toEqual([body]);
    expect(await runWith({ 'x-argorant-signature': 'sha256=bad' })).toEqual([]);
    expect(await runWith({ 'x-argorant-signature': sig }, 'c2')).toEqual([]);
  });

  it('verifySignature passes when no raw body is available', () => {
    expect(verifySignature({ secret: 's', rawBody: undefined, signature: undefined })).toBe(true);
  });
});
