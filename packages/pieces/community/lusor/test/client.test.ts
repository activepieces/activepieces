import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  crawlAction,
  getPhoneTaskResultAction,
  interactAction,
  listPhonesAction,
  lusor,
  lusorAuth,
  mapAction,
  runPhoneTaskAction,
  scrapeAction,
  searchAction,
  stopSessionAction,
} from '../src/index';
import {
  LusorClient,
  LusorClientError,
  parseBaseUrl,
  redactSecret,
  validateDirectActions,
  validateMaxCredits,
  validateRequestKey,
} from '../src/lib/common/client';

interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  redirect?: RequestRedirect;
}

function makeMockFetch(
  handler: (req: RecordedRequest) => {
    status: number;
    body?: unknown;
    headers?: Record<string, string>;
  },
): { fetchFn: typeof fetch; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const headers: Record<string, string> = {};
    if (
      init?.headers &&
      !(init.headers instanceof Headers) &&
      !Array.isArray(init.headers)
    ) {
      for (const [k, v] of Object.entries(init.headers)) {
        headers[k.toLowerCase()] = String(v);
      }
    }
    const rawBody =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as unknown)
        : undefined;
    const recorded: RecordedRequest = {
      url,
      method: init?.method ?? 'GET',
      headers,
      body: rawBody,
      redirect: init?.redirect,
    };
    requests.push(recorded);
    const result = handler(recorded);
    return new Response(
      result.body === undefined ? '' : JSON.stringify(result.body),
      {
        status: result.status,
        headers: {
          'content-type': 'application/json',
          ...(result.headers ?? {}),
        },
      },
    );
  }) as typeof fetch;
  return { fetchFn, requests };
}

function makeSecretAuth(secret: string) {
  return {
    type: AppConnectionType.SECRET_TEXT as const,
    secret_text: secret,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('@activepieces/piece-lusor', () => {
  it('registers piece metadata and all actions', () => {
    expect(lusor.displayName).toBe('Lusor');
    expect(lusor.auth?.type).toBe('SECRET_TEXT');
    expect(Object.keys(lusor.actions())).toEqual([
      'list_phones',
      'run_phone_task',
      'get_phone_task_result',
      'stop_session',
      'scrape',
      'search',
      'crawl',
      'map',
      'interact',
    ]);
    expect(listPhonesAction.name).toBe('list_phones');
    expect(runPhoneTaskAction.name).toBe('run_phone_task');
    expect(getPhoneTaskResultAction.name).toBe('get_phone_task_result');
    expect(stopSessionAction.name).toBe('stop_session');
    expect(scrapeAction.name).toBe('scrape');
    expect(searchAction.name).toBe('search');
    expect(crawlAction.name).toBe('crawl');
    expect(mapAction.name).toBe('map');
    expect(interactAction.name).toBe('interact');
  });

  it('enforces HTTPS and strict loopback HTTP rules in parseBaseUrl', () => {
    expect(parseBaseUrl(undefined)).toEqual({
      ok: true,
      url: 'https://api.lusor.ai',
    });
    expect(parseBaseUrl('https://api.lusor.ai/')).toEqual({
      ok: true,
      url: 'https://api.lusor.ai',
    });
    expect(parseBaseUrl('http://localhost:8787/')).toEqual({
      ok: true,
      url: 'http://localhost:8787',
    });
    expect(parseBaseUrl('http://127.0.0.1:8787')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:8787',
    });
    expect(parseBaseUrl('http://[::1]:8787')).toEqual({
      ok: true,
      url: 'http://[::1]:8787',
    });

    for (const invalid of [
      'http://api.lusor.ai',
      'http://127.0.0.2:8787',
      'ftp://api.lusor.ai',
      'https://user:pass@api.lusor.ai',
      'https://@api.lusor.ai',
      'https://api.lusor.ai/@v1',
      'https://api.lusor.ai/user@host',
      'http://localhost:8787/@test',
      'https://api.lusor.ai?foo=bar',
      'https://api.lusor.ai#frag',
      'https://api.lusor.ai?',
      'https://api.lusor.ai#',
      'https://api.lusor.ai/?',
      'https://api.lusor.ai/#',
    ]) {
      const parsed = parseBaseUrl(invalid);
      expect(parsed.ok, `expected rejection for ${invalid}`).toBe(false);
    }
  });

  it('validates request keys and max credits', () => {
    expect(validateRequestKey(undefined)).toBeUndefined();
    expect(validateRequestKey('   ')).toBeUndefined();
    expect(validateRequestKey(' wf-step-42 ')).toBe('wf-step-42');
    expect(() => validateRequestKey('has spaces')).toThrow(/Request Key/);
    expect(() => validateRequestKey('a'.repeat(256))).toThrow(/Request Key/);

    expect(validateMaxCredits(undefined)).toBeUndefined();
    expect(validateMaxCredits(100)).toBe(100);
    expect(() => validateMaxCredits(0)).toThrow(/Max Credits/);
    expect(() => validateMaxCredits(-5)).toThrow(/Max Credits/);
    expect(() => validateMaxCredits(1.5)).toThrow(/Max Credits/);
  });

  it('disables redirects and redacts API keys from errors and serialization', async () => {
    const secret = 'lusor_sk_test_secret_value_12345';
    const { fetchFn, requests } = makeMockFetch(() => ({
      status: 302,
      headers: { location: 'https://evil.example/steal' },
    }));
    const client = new LusorClient({
      apiKey: secret,
      baseUrl: 'https://api.lusor.ai',
      fetchFn,
    });

    expect(client.toString().includes(secret)).toBe(false);
    expect(JSON.stringify(client).includes(secret)).toBe(false);

    await expect(client.verifyCredentials()).rejects.toThrow(LusorClientError);
    try {
      await client.verifyCredentials();
    } catch (error) {
      expect(error).toBeInstanceOf(LusorClientError);
      const clientErr = error as LusorClientError;
      expect(clientErr.errorCode).toBe('redirect_blocked');
      expect(clientErr.statusCode).toBe(302);
      expect(clientErr.message.includes(secret)).toBe(false);
    }
    expect(requests[0]?.redirect).toBe('manual');
    expect(requests[0]?.headers['x-api-key']).toBe(secret);

    const errorMock = makeMockFetch(() => ({
      status: 401,
      body: {
        error: `unauthorized:${secret}`,
        message: `Invalid key ${secret} in X-Api-Key: ${secret}`,
      },
    }));
    const failingClient = new LusorClient({
      apiKey: secret,
      fetchFn: errorMock.fetchFn,
    });
    try {
      await failingClient.listPhones();
      expect.unreachable('expected listPhones to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(LusorClientError);
      const clientErr = error as LusorClientError;
      expect(clientErr.message.includes(secret)).toBe(false);
      expect(clientErr.message).toContain('[REDACTED]');
      expect(clientErr.errorCode).toBe('unauthorized:[REDACTED]');
    }
    expect(redactSecret(`token=${secret}`, secret)).toBe('token=[REDACTED]');
  });

  it('enforces 0-based InteractEngine targeting and rejects legacy bare index', () => {
    expect(validateDirectActions({ type: 'tap', ref: 'e0', seq: 1 })).toEqual({
      type: 'tap',
      ref: 'e0',
      seq: 1,
    });
    expect(
      validateDirectActions({ type: 'tap', text: 'Search', index: 0 }),
    ).toEqual({
      type: 'tap',
      text: 'Search',
      index: 0,
    });
    expect(validateDirectActions({ type: 'tap', x: 100, y: 200 })).toEqual({
      type: 'tap',
      x: 100,
      y: 200,
    });
    expect(
      validateDirectActions({
        type: 'fill',
        selector: { desc: 'Search field', index: 0 },
        text: 'Wi-Fi',
      }),
    ).toEqual({
      type: 'fill',
      selector: { desc: 'Search field', index: 0 },
      text: 'Wi-Fi',
    });

    expect(() => validateDirectActions({ type: 'tap', index: 1 })).toThrow(
      /bare index/i,
    );
    expect(() =>
      validateDirectActions({ type: 'fill', index: 1, text: 'hi' }),
    ).toThrow(/bare index/i);
    expect(() =>
      validateDirectActions({
        type: 'fill',
        index: 0,
        selector: { text: 'Search' },
        text: 'hi',
      }),
    ).toThrow(/Top-level fill\.index/i);
    expect(() =>
      validateDirectActions({ type: 'tap', text: 'OK', index: -1 }),
    ).toThrow(/0-based/i);
    expect(() =>
      validateDirectActions({ type: 'tap', ref: 'bad' }),
    ).toThrow(/snapshot ref/i);
  });

  it('routes all canonical endpoints, sends Idempotency-Key, and polls async tasks', async () => {
    let pollCount = 0;
    const { fetchFn, requests } = makeMockFetch((req) => {
      if (req.method === 'GET' && req.url.endsWith('/v1/devices')) {
        return {
          status: 200,
          body: { data: [{ id: 'dev_1', name: 'Pixel 9' }] },
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/scrape')) {
        return { status: 202, body: { id: 'scr_1', status: 'processing' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/scrape/scr_1')) {
        pollCount += 1;
        return {
          status: 200,
          body: {
            id: 'scr_1',
            status: pollCount >= 2 ? 'completed' : 'processing',
            data: { markdown: '# About' },
          },
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/search')) {
        return { status: 202, body: { id: 'sea_1' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/search/sea_1')) {
        return { status: 200, body: { id: 'sea_1', status: 'completed', data: [] } };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/crawl')) {
        return { status: 202, body: { id: 'crw_1' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/crawl/crw_1')) {
        return { status: 200, body: { id: 'crw_1', status: 'completed', data: [] } };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/map')) {
        return { status: 200, body: { links: ['app://settings/general'] } };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/interact')) {
        return { status: 202, body: { id: 'int_1' } };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/interact/int_1')) {
        return { status: 202, body: { id: 'int_1', status: 'processing' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/interact/int_1')) {
        return {
          status: 200,
          body: { id: 'int_1', status: 'completed', screen: { seq: 1, elements: [] } },
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/interact/int_1/stop')) {
        return { status: 200, body: { status: 'stopped' } };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/agent')) {
        return { status: 202, body: { id: 'agt_1' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/agent/agt_1')) {
        return {
          status: 200,
          body: { id: 'agt_1', status: 'completed', data: 'done' },
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/v1/sessions/agt_1/stop')) {
        return { status: 200, body: { status: 'stopped' } };
      }
      return { status: 404, body: { error: 'not_found' } };
    });

    const client = new LusorClient({
      apiKey: 'lusor_sk_unit_test',
      fetchFn,
      sleepFn: async () => undefined,
    });

    const devices = await client.listPhones();
    expect(Array.isArray(devices['data'])).toBe(true);

    const scraped = await client.scrape({ url: 'app://settings/general/about' });
    expect(scraped['status']).toBe('completed');

    const searched = await client.search({ query: 'coffee', app: 'tiktok' });
    expect(searched['status']).toBe('completed');

    const crawled = await client.crawl({ url: 'app://settings', limit: 3 });
    expect(crawled['status']).toBe('completed');

    const mapped = await client.map({ url: 'app://settings' });
    expect(mapped['links']).toEqual(['app://settings/general']);

    const started = await client.interactStart({
      url: 'app://settings',
      direct: { type: 'state' },
    });
    expect(started['status']).toBe('completed');

    const continued = await client.interactContinue('int_1', {
      direct: { type: 'tap', ref: 'e0', seq: 1 },
    });
    expect(continued['status']).toBe('completed');

    const stoppedInteract = await client.interactStop('int_1');
    expect(stoppedInteract['status']).toBe('stopped');

    const agentResult = await client.agent(
      { prompt: 'Read battery percentage', device: 'dev_1', maxCredits: 100 },
      { idempotencyKey: 'flow-step-1' },
    );
    expect(agentResult['data']).toBe('done');

    const agentPost = requests.find(
      (r) => r.method === 'POST' && r.url.endsWith('/v1/agent'),
    );
    expect(agentPost?.headers['idempotency-key']).toBe('flow-step-1');
    expect(agentPost?.body).toEqual({
      prompt: 'Read battery percentage',
      device: 'dev_1',
      maxCredits: 100,
    });

    const stoppedSession = await client.stopSession('agt_1');
    expect(stoppedSession['status']).toBe('stopped');

    await expect(
      client.interactStart({ direct: { type: 'tap', index: 1 } }),
    ).rejects.toThrow(/bare index/i);
    expect(
      requests.some(
        (r) =>
          r.url.endsWith('/v1/interact') &&
          JSON.stringify(r.body).includes('"index":1'),
      ),
    ).toBe(false);
  });

  it('executes run_phone_task with device, requestKey, and maxCredits and fetches result via get_phone_task_result', async () => {
    const { fetchFn, requests } = makeMockFetch((req) => {
      if (req.method === 'POST' && req.url.endsWith('/v1/agent')) {
        return { status: 202, body: { id: 'agt_42' } };
      }
      if (req.method === 'GET' && req.url.endsWith('/v1/agent/agt_42')) {
        return {
          status: 200,
          body: { id: 'agt_42', status: 'completed', data: 'Android 15' },
        };
      }
      return { status: 404, body: { error: 'not_found' } };
    });
    vi.stubGlobal('fetch', fetchFn);

    const started = await runPhoneTaskAction.run({
      auth: makeSecretAuth('lusor_sk_unit_test'),
      propsValue: {
        prompt: 'Check OS version',
        device: 'dev_1',
        requestKey: 'wf-run-42',
        maxCredits: 50,
        schema: undefined,
        read: 'hybrid',
        workspaceId: undefined,
        wait: false,
        timeoutSeconds: undefined,
        baseUrl: undefined,
      },
    } as never);
    expect(started).toEqual({ id: 'agt_42' });
    expect(requests[0]?.headers['idempotency-key']).toBe('wf-run-42');
    expect(requests[0]?.body).toEqual({
      prompt: 'Check OS version',
      device: 'dev_1',
      maxCredits: 50,
      read: 'hybrid',
    });

    const result = await getPhoneTaskResultAction.run({
      auth: makeSecretAuth('lusor_sk_unit_test'),
      propsValue: {
        taskId: 'agt_42',
        workspaceId: undefined,
        baseUrl: undefined,
      },
    } as never);
    expect(result).toEqual({
      id: 'agt_42',
      status: 'completed',
      data: 'Android 15',
    });
  });

  it('validates auth and action input constraints', async () => {
    const result = await lusorAuth.validate?.({
      auth: 'bad key with spaces',
      server: { apiUrl: 'http://localhost', publicUrl: 'http://localhost' },
    } as never);
    expect(result?.valid).toBe(false);

    await expect(
      interactAction.run({
        auth: makeSecretAuth('lusor_sk_unit_test'),
        propsValue: {
          operation: 'continue',
          taskId: undefined,
          url: undefined,
          app: undefined,
          prompt: undefined,
          code: undefined,
          direct: undefined,
          read: undefined,
          formats: undefined,
          freshLaunch: undefined,
          haltOnInterruption: undefined,
          device: undefined,
          workspaceId: undefined,
          wait: true,
          timeoutSeconds: undefined,
          baseUrl: undefined,
        },
      } as never),
    ).rejects.toThrow(/taskId is required/i);

    await expect(
      runPhoneTaskAction.run({
        auth: makeSecretAuth('lusor_sk_unit_test'),
        propsValue: {
          prompt: '   ',
          device: undefined,
          requestKey: undefined,
          maxCredits: undefined,
          schema: undefined,
          read: undefined,
          workspaceId: undefined,
          wait: true,
          timeoutSeconds: undefined,
          baseUrl: undefined,
        },
      } as never),
    ).rejects.toThrow(/prompt is required/i);

    await expect(
      runPhoneTaskAction.run({
        auth: makeSecretAuth('lusor_sk_unit_test'),
        propsValue: {
          prompt: 'Open Settings',
          device: undefined,
          requestKey: 'bad key',
          maxCredits: undefined,
          schema: undefined,
          read: undefined,
          workspaceId: undefined,
          wait: false,
          timeoutSeconds: undefined,
          baseUrl: undefined,
        },
      } as never),
    ).rejects.toThrow(/Request Key/);

    await expect(
      runPhoneTaskAction.run({
        auth: makeSecretAuth('lusor_sk_unit_test'),
        propsValue: {
          prompt: 'Open Settings',
          device: undefined,
          requestKey: undefined,
          maxCredits: 0,
          schema: undefined,
          read: undefined,
          workspaceId: undefined,
          wait: false,
          timeoutSeconds: undefined,
          baseUrl: undefined,
        },
      } as never),
    ).rejects.toThrow(/Max Credits/);
  });

  it('populates device dropdown options and redacts errors', async () => {
    const secret = 'lusor_sk_dropdown_secret';
    const unauthState = await runPhoneTaskAction.props.device.options(
      { auth: undefined, workspaceId: undefined, baseUrl: undefined } as never,
      {} as never,
    );
    expect(unauthState.disabled).toBe(true);
    expect(unauthState.options).toEqual([]);

    const { fetchFn } = makeMockFetch(() => ({
      status: 200,
      body: {
        data: [
          { id: 'dev_1', name: 'Pixel 9', platform: 'android', connected: true },
          { id: 'dev_2', name: 'iPhone 16', platform: 'ios', connected: false },
        ],
      },
    }));
    vi.stubGlobal('fetch', fetchFn);

    const loaded = await runPhoneTaskAction.props.device.options(
      {
        auth: makeSecretAuth(secret),
        workspaceId: undefined,
        baseUrl: undefined,
      } as never,
      {} as never,
    );
    expect(loaded.disabled).toBe(false);
    expect(loaded.options).toEqual([
      { label: 'Pixel 9 (connected, android)', value: 'dev_1' },
      { label: 'iPhone 16 (offline, ios)', value: 'dev_2' },
    ]);

    const failingFetch = makeMockFetch(() => ({
      status: 401,
      body: { message: `Denied for ${secret}` },
    }));
    vi.stubGlobal('fetch', failingFetch.fetchFn);

    const failed = await runPhoneTaskAction.props.device.options(
      {
        auth: makeSecretAuth(secret),
        workspaceId: undefined,
        baseUrl: undefined,
      } as never,
      {} as never,
    );
    expect(failed.disabled).toBe(true);
    expect(failed.placeholder?.includes(secret)).toBe(false);
    expect(failed.placeholder).toContain('[REDACTED]');
  });
});
