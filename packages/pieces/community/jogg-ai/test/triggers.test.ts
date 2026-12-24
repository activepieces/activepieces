import { createHmac } from 'crypto';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { joggAi } from '../src/index';
import { videoGeneratedSuccessfully } from '../src/lib/triggers/video-generation-events';
import { videoGenerationFailed } from '../src/lib/triggers/video-generation-failed';

function makeStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key: string) => (data.has(key) ? data.get(key) : null),
    put: async (key: string, value: unknown) => {
      data.set(key, value);
      return value;
    },
    delete: async (key: string) => {
      data.delete(key);
    },
  };
}

function call({ fn, target, context }: { fn: unknown; target: unknown; context: unknown }): Promise<unknown> {
  if (typeof fn !== 'function') throw new Error('not a function');
  return Promise.resolve(Reflect.apply(fn, target, [context]));
}

function runCtx({
  store,
  body,
  headers = {},
  rawBody,
}: {
  store: ReturnType<typeof makeStore>;
  body: unknown;
  headers?: Record<string, string>;
  rawBody?: string;
}) {
  return { auth: { secret_text: 'k' }, propsValue: {}, store, payload: { body, headers, rawBody } };
}

function sign({ secret, raw }: { secret: string; raw: string }): string {
  return createHmac('sha256', secret).update(raw).digest('hex');
}

function event({ id, name, data = { video_id: 'v1' } }: { id?: string; name: string; data?: unknown }) {
  return { event_id: id, event: name, timestamp: 1732806631, data };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('video generated successfully trigger', () => {
  it('is registered on the piece', () => {
    expect(Object.keys(joggAi.triggers())).toContain('videoGeneratedSuccessfully');
  });

  const trigger = videoGeneratedSuccessfully;

  it('stores data.endpoint_id from the v2 response on enable', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { code: 0, msg: 'Success', data: { endpoint_id: 'wh_1', secret: 'whsec' } },
    });
    const store = makeStore();
    await call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), webhookUrl: 'https://h/w' } });
    expect(store.data.get('_video_generation_success_webhook')).toMatchObject({ endpoint_ids: ['wh_1'], secret: 'whsec' });
    const sent = spy.mock.calls[0][0];
    expect(sent.url).toBe('https://api.jogg.ai/v2/endpoint');
    expect(sent.method).toBe(HttpMethod.POST);
    expect(JSON.stringify(sent.body)).toContain('generated_avatar_video_success');
  });

  it('deletes the new endpoint when saving it fails, and explains a missing endpoint_id', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { code: 0, msg: 'Success', data: { endpoint_id: 'wh_2', secret: 's' } },
    });
    const store = makeStore();
    const failing = { ...store, put: async () => { throw new Error('store down'); } };
    await expect(
      call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), store: failing, webhookUrl: 'https://h/w' } })
    ).rejects.toThrow('store down');
    expect(spy.mock.calls[1][0]).toMatchObject({ method: HttpMethod.DELETE, url: 'https://api.jogg.ai/v2/endpoint/wh_2' });
    spy.mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: {} } });
    await expect(
      call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), webhookUrl: 'https://h/w' } })
    ).rejects.toThrow('did not include an endpoint_id');
  });

  it('deletes the stored endpoint on disable', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { code: 0, msg: 'Success', data: {} },
    });
    const store = makeStore();
    store.data.set('_video_generation_success_webhook', { endpoint_id: 'wh_1' });
    await call({ fn: trigger.onDisable, target: trigger, context: runCtx({ store, body: {} }) });
    expect(spy.mock.calls[0][0].url).toBe('https://api.jogg.ai/v2/endpoint/wh_1');
    expect(spy.mock.calls[0][0].method).toBe(HttpMethod.DELETE);
    expect(store.data.has('_video_generation_success_webhook')).toBe(false);
  });

  it.each([
    ['code 10104', { code: 10104, msg: 'Record not found' }, 200],
    ['a plain 404', '404 page not found', 404],
    ['a plain 410', 'gone', 410],
  ])('treats an endpoint that is already gone (%s) as removed', async (_name, body, status) => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    if (status === 200) spy.mockResolvedValue({ status, headers: {}, body });
    else spy.mockRejectedValue(new HttpError({}, { status, responseBody: body }));
    const store = makeStore();
    store.data.set('_video_generation_success_webhook', { endpoint_id: 'wh_1' });
    await call({ fn: trigger.onDisable, target: trigger, context: runCtx({ store, body: {} }) });
    expect(store.data.has('_video_generation_success_webhook')).toBe(false);
  });

  it('keeps the endpoint id when the delete fails, and removes it on the next enable', async () => {
    const store = makeStore();
    store.data.set('_video_generation_success_webhook', { endpoint_id: 'wh_old' });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 500, responseBody: 'down' }));
    await expect(call({ fn: trigger.onDisable, target: trigger, context: runCtx({ store, body: {} }) })).rejects.toThrow('HTTP 500');
    expect(store.data.get('_video_generation_success_webhook')).toEqual({ endpoint_ids: ['wh_old'] });
    spy.mockClear();
    spy.mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: 'wh_new', secret: 's' } } });
    await call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), webhookUrl: 'https://h/w' } });
    expect(spy.mock.calls.map(([request]) => [request.method, new URL(request.url).pathname])).toEqual([
      [HttpMethod.DELETE, '/v2/endpoint/wh_old'],
      [HttpMethod.POST, '/v2/endpoint'],
    ]);
    expect(store.data.get('_video_generation_success_webhook')).toMatchObject({ endpoint_ids: ['wh_new'], secret: 's' });
  });

  it('keeps an endpoint that still cannot be removed, so the next disable tries it again', async () => {
    const store = makeStore();
    store.data.set('_video_generation_success_webhook', { endpoint_ids: ['wh_old'] });
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.method === HttpMethod.DELETE) throw new HttpError({}, { status: 500, responseBody: 'down' });
      return { status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: 'wh_new', secret: 's' } } };
    });
    await call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), webhookUrl: 'https://h/w' } });
    expect(store.data.get('_video_generation_success_webhook')).toMatchObject({ endpoint_ids: ['wh_new', 'wh_old'], secret: 's' });
    spy.mockReset().mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success' } });
    await call({ fn: trigger.onDisable, target: trigger, context: runCtx({ store, body: {} }) });
    expect(spy.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual(['/v2/endpoint/wh_new', '/v2/endpoint/wh_old']);
  });

  it('accepts a delivery signed before a republish, and drops the secret before that', async () => {
    const store = makeStore();
    const deliver = ({ id, secret }: { id: string; secret: string }) => {
      const body = event({ id, name: 'generated_video_success', data: { video_id: id } });
      const raw = JSON.stringify(body);
      const headers = { 'x-webhook-signature': sign({ secret, raw }) };
      return call({ fn: trigger.run, target: trigger, context: runCtx({ store, body, rawBody: raw, headers }) });
    };
    for (const secret of ['one', 'two', 'three']) {
      vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: `wh_${secret}`, secret } } });
      await call({ fn: trigger.onDisable, target: trigger, context: runCtx({ store, body: {} }) });
      await call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), webhookUrl: 'https://h/w' } });
    }
    expect(await deliver({ id: 'a', secret: 'three' })).toHaveLength(1);
    expect(await deliver({ id: 'b', secret: 'two' })).toHaveLength(1);
    expect(await deliver({ id: 'c', secret: 'one' })).toEqual([]);
  });

  it('accepts the earlier secret after a key change, but only for 15 minutes', async () => {
    const store = makeStore();
    for (const key of ['first', 'second']) {
      vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: `wh_${key}`, secret: key } } });
      const context = { ...runCtx({ store, body: {} }), auth: { secret_text: key }, webhookUrl: 'https://h/w' };
      await call({ fn: trigger.onDisable, target: trigger, context });
      await call({ fn: trigger.onEnable, target: trigger, context });
    }
    const deliver = (id: string) => {
      const body = event({ id, name: 'generated_video_success', data: { video_id: id } });
      const raw = JSON.stringify(body);
      const headers = { 'x-webhook-signature': sign({ secret: 'first', raw }) };
      return call({ fn: trigger.run, target: trigger, context: runCtx({ store, body, rawBody: raw, headers }) });
    };
    expect(await deliver('a')).toHaveLength(1);
    const later = Date.now() + 16 * 60 * 1000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect(await deliver('b')).toEqual([]);
  });

  it('remembers an endpoint on another account and removes it once that key is back', async () => {
    const store = makeStore();
    const live = new Map([['one', new Set<string>()], ['two', new Set<string>()]]);
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      const key = String(request.headers?.['x-api-key']);
      const endpoints = live.get(key) ?? new Set<string>();
      if (request.method === HttpMethod.DELETE) {
        const isRemoved = endpoints.delete(request.url.split('/').pop() ?? '');
        return { status: 200, headers: {}, body: isRemoved ? { code: 0, msg: 'Success' } : { code: 10104, msg: 'Record not found' } };
      }
      const id = `${key}_${endpoints.size}`;
      endpoints.add(id);
      return { status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: id, secret: id } } };
    });
    const enable = (key: string) =>
      call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), auth: { secret_text: key }, webhookUrl: 'https://h/w' } });
    await enable('one');
    await enable('two');
    expect(store.data.get('_video_generation_success_webhook')).toMatchObject({ endpoint_ids: ['two_0'], lost_endpoint_ids: ['one_0'] });
    expect(store.data.get('_video_generation_success_webhook')).not.toHaveProperty('previous_secret');
    await enable('one');
    expect(live.get('one')?.size).toBe(1);
    expect(store.data.get('_video_generation_success_webhook')).toMatchObject({ lost_endpoint_ids: ['two_0'] });
  });

  it('gives the flow both ids whichever one JoggAI sent', async () => {
    const send = (data: unknown) =>
      call({ fn: trigger.run, target: trigger, context: runCtx({ store: makeStore(), body: event({ id: 'e', name: 'generated_video_success', data }) }) });
    expect(await send({ video_id: 'v1' })).toMatchObject([{ data: { video_id: 'v1', project_id: 'v1' } }]);
    expect(await send({ project_id: 'p1' })).toMatchObject([{ data: { video_id: 'p1', project_id: 'p1' } }]);
  });

  it('remembers two videos whose deliveries run at the same time', async () => {
    const store = makeStore();
    const send = (id: string) =>
      call({ fn: trigger.run, target: trigger, context: runCtx({ store, body: event({ id, name: 'generated_video_success', data: { video_id: id } }) }) });
    expect((await Promise.all([send('v1'), send('v2')])).flat()).toHaveLength(2);
    expect([await send('v1'), await send('v2')]).toEqual([[], []]);
  });

  it('refuses an empty endpoint_id', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: '' } } });
    await expect(
      call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store: makeStore(), body: {} }), webhookUrl: 'https://h/w' } })
    ).rejects.toThrow('did not include an endpoint_id');
  });

  it('names the endpoint when neither saving nor removing it works', async () => {
    const store = makeStore();
    vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { code: 0, msg: 'Success', data: { endpoint_id: 'wh_3' } } })
      .mockRejectedValue(new HttpError({}, { status: 500, responseBody: 'down' }));
    const failing = { ...store, put: async () => { throw new Error('store down'); } };
    await expect(
      call({ fn: trigger.onEnable, target: trigger, context: { ...runCtx({ store, body: {} }), store: failing, webhookUrl: 'https://h/w' } })
    ).rejects.toThrow(/store down.*wh_3 could not be removed/);
  });

  it('gives deliveries for one video that arrive together the same dedupe key', async () => {
    const store = makeStore();
    const slowStore = { ...store, get: async () => null };
    const outputs = await Promise.all(
      ['generated_video_success', 'generated_avatar_video_success'].map((name) =>
        call({ fn: trigger.run, target: trigger, context: { ...runCtx({ store, body: event({ id: name, name }) }), store: slowStore } })
      )
    );
    const keys = outputs.flatMap((items) =>
      Array.isArray(items) ? items.map((item: Record<string, unknown>) => item[DEDUPE_KEY_PROPERTY]) : []
    );
    expect(keys).toEqual(['v1:success', 'v1:success']);
  });

  it('falls back to project_id when video_id is empty, and skips an event with neither', async () => {
    const store = makeStore();
    const send = ({ id, data }: { id: string; data: unknown }) =>
      call({ fn: trigger.run, target: trigger, context: runCtx({ store, body: event({ id, name: 'generated_video_success', data }) }) });
    expect(await send({ id: 'a', data: { video_id: '', project_id: 'p1' } })).toHaveLength(1);
    expect(await send({ id: 'b', data: { video_id: null, project_id: 'p2' } })).toHaveLength(1);
    expect(await send({ id: 'c', data: { video_id: null, project_id: null } })).toEqual([]);
  });

  it('still knows a delivery after 300 newer videos', async () => {
    const store = makeStore();
    const send = (id: string) =>
      call({ fn: trigger.run, target: trigger, context: runCtx({ store, body: event({ id, name: 'generated_video_success', data: { video_id: id } }) }) });
    for (let i = 0; i <= 300; i++) await send(`v${i}`);
    expect(await send('v0')).toEqual([]);
  });

  it('accepts video_id payloads for each success event and ignores failures', async () => {
    const store = makeStore();
    for (const name of ['generated_video_success', 'generated_avatar_video_success', 'generated_template_video_success']) {
      const out = await call({
        fn: trigger.run,
        target: trigger,
        context: runCtx({ store, body: event({ id: name, name, data: { video_id: name } }) }),
      });
      expect(out).toHaveLength(1);
    }
    const failed = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body: event({ id: 'x', name: 'generated_avatar_video_failed' }) }),
    });
    expect(failed).toEqual([]);
  });

  it('drops duplicate deliveries of the same event_id', async () => {
    const store = makeStore();
    const body = event({ id: 'evt_1', name: 'generated_avatar_video_success' });
    expect(await call({ fn: trigger.run, target: trigger, context: runCtx({ store, body }) })).toHaveLength(1);
    expect(await call({ fn: trigger.run, target: trigger, context: runCtx({ store, body }) })).toEqual([]);
  });

  it('fires once per video and outcome even when generic and per-type events both arrive', async () => {
    const store = makeStore();
    const first = await call({ fn: trigger.run, target: trigger, context: runCtx({ store, body: event({ id: 'e1', name: 'generated_video_success' }) }) });
    const second = await call({ fn: trigger.run, target: trigger, context: runCtx({ store, body: event({ id: 'e2', name: 'generated_avatar_video_success' }) }) });
    expect(first).toHaveLength(1);
    expect(second).toEqual([]);
  });

  it('verifies X-Webhook-Signature against the raw body when a secret is stored', async () => {
    const store = makeStore();
    store.data.set('_video_generation_success_webhook', { endpoint_id: 'wh_1', secret: 'whsec' });
    const body = event({ id: 'e9', name: 'generated_avatar_video_success', data: { video_id: 'v9' } });
    const raw = JSON.stringify(body);
    const bad = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body, rawBody: raw, headers: { 'x-webhook-signature': sign({ secret: 'other', raw }) } }),
    });
    const missing = await call({ fn: trigger.run, target: trigger, context: runCtx({ store, body, rawBody: raw }) });
    const good = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body, rawBody: raw, headers: { 'X-Webhook-Signature': sign({ secret: 'whsec', raw }) } }),
    });
    expect(bad).toEqual([]);
    expect(missing).toEqual([]);
    expect(good).toHaveLength(1);
  });

  it('ignores payloads without a video or project id', async () => {
    const store = makeStore();
    const out = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body: event({ id: 'e', name: 'generated_video_success', data: {} }) }),
    });
    expect(out).toEqual([]);
  });
});

describe('video generation failed trigger', () => {
  it('accepts failed events only', async () => {
    const store = makeStore();
    const trigger = videoGenerationFailed;
    const ok = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body: event({ id: 'a', name: 'generated_template_video_failed' }) }),
    });
    const skipped = await call({
      fn: trigger.run,
      target: trigger,
      context: runCtx({ store, body: event({ id: 'b', name: 'generated_avatar_video_success' }) }),
    });
    expect(ok).toHaveLength(1);
    expect(skipped).toEqual([]);
  });
});
