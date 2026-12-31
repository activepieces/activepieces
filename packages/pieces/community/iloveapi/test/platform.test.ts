import { Readable } from 'stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { iLoveApi } from '../src/lib/common/client';
import { iloveHost } from '../src/lib/common/host';
import { iloveapiAuth } from '../src/lib/common/auth';
import { iloveapi } from '../src/index';
import { Route, defaultRoutes, fakeContext, loose, mockHttp, record } from './helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('host allow-list', () => {
  it.each(['api11.ilovepdf.com', 'api8g.iloveimg.com', 'api.iloveapi.com'])('accepts %s', (host) => {
    expect(iloveHost.assertServerHost(host)).toBe(host);
  });
  it.each(['api.ilovepdf.com.evil.io', 'user@api.ilovepdf.com', '//api.ilovepdf.com', 'evil.com/x.ilovepdf.com', 'api.ilovepdf.com:444', '', undefined])(
    'refuses %s',
    (host) => {
      expect(() => iloveHost.assertServerHost(host)).toThrow(/unexpected server/);
    }
  );
  it('refuses URLs with credentials, ports or http', () => {
    expect(iloveHost.isAllowedUrl('https://u:p@api.ilovepdf.com/v1')).toBe(false);
    expect(iloveHost.isAllowedUrl('http://api.ilovepdf.com/v1')).toBe(false);
    expect(iloveHost.isAllowedUrl('https://api.ilovepdf.com:8443/v1')).toBe(false);
    expect(iloveHost.isAllowedUrl('https://api.ilovepdf.com/v1')).toBe(true);
  });
});

describe('request helper', () => {
  it('trims the key, redacts the auth body and verifies TLS', async () => {
    const calls = mockHttp(defaultRoutes());
    await iLoveApi.authenticate({ publicKey: ' key ' });
    expect(calls[0]).toMatchObject({ body: { public_key: 'key' }, redact: true, hasDispatcher: true, followRedirects: false });
  });

  it('retries a 429 with backoff and then succeeds', async () => {
    vi.useFakeTimers();
    let count = 0;
    mockHttp([
      {
        method: 'POST',
        match: () => true,
        reply: () => {
          count += 1;
          return count < 3 ? { status: 429, body: { error: { message: 'slow down' } } } : { body: { token: 't' } };
        },
      },
    ]);
    const promise = iLoveApi.authenticate({ publicKey: 'k' });
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(promise).resolves.toBe('t');
    expect(count).toBe(3);
  });

  it('gives up after repeated 429s with a rate limit message', async () => {
    vi.useFakeTimers();
    mockHttp([{ method: 'POST', match: () => true, status: 429, body: {} }]);
    const promise = iLoveApi.authenticate({ publicKey: 'k' }).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    const error = await promise;
    expect(String(error)).toMatch(/rate limit/);
    expect(error).toHaveProperty('status', 429);
  });

  it('caps download size', async () => {
    const big = Buffer.alloc(1024 * 1024);
    mockHttp([
      {
        method: 'GET',
        match: () => true,
        reply: () => ({ body: Readable.from(Array.from({ length: 101 }, () => big)) }),
      },
    ]);
    await expect(iLoveApi.downloadResult({ token: 't', server: 'api1.ilovepdf.com', task: 'T' })).rejects.toThrow(/100 MB/);
  });

  it('enforces its own download deadline', async () => {
    vi.useFakeTimers();
    mockHttp([{ method: 'GET', match: () => true, reply: () => ({ body: new Readable({ read() { return; } }) }) }]);
    const promise = iLoveApi.downloadResult({ token: 't', server: 'api1.ilovepdf.com', task: 'T' }).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(121_000);
    expect(String(await promise)).toMatch(/did not finish/);
  });
});

describe('auth validate', () => {
  it('reports invalid only on 401/403', async () => {
    mockHttp([{ method: 'POST', match: () => true, status: 401, body: { name: 'Unauthorized' } }]);
    await expect(iloveapiAuth.validate?.(loose({ auth: 'k' }))).resolves.toEqual({ valid: false, error: 'Invalid iLoveAPI project public key.' });
    vi.restoreAllMocks();
    mockHttp([{ method: 'POST', match: () => true, status: 500, body: { name: 'ServerError' } }]);
    const result = await iloveapiAuth.validate?.(loose({ auth: 'k' }));
    expect(result).toMatchObject({ valid: false });
    expect(record(result)['error']).toMatch(/Could not verify/);
  });
  it('accepts a working key', async () => {
    mockHttp(defaultRoutes());
    await expect(iloveapiAuth.validate?.(loose({ auth: 'k' }))).resolves.toEqual({ valid: true });
  });
});

describe('custom api call', () => {
  const action = iloveapi.actions()['custom_api_call'];
  function callWith({ propsValue, routes }: { propsValue: Record<string, unknown>; routes?: Route[] }) {
    const calls = mockHttp([...defaultRoutes(), ...(routes ?? [{ method: 'GET', match: () => true, body: { ok: true } }])]);
    const { context } = fakeContext({ method: 'GET', ...propsValue });
    return { calls, result: Promise.resolve(action.run(loose(context))) };
  }

  it('keeps its name and shows the whole output', () => {
    expect(action.name).toBe('custom_api_call');
    expect(action.outputSchema).toBeUndefined();
  });

  it.each([
    ['signature/list', 'https://api.ilovepdf.com/v1/signature/list'],
    ['/signature/list', 'https://api.ilovepdf.com/v1/signature/list'],
    ['https://api.ilovepdf.com/v1/signature/list', 'https://api.ilovepdf.com/v1/signature/list'],
    ['https://api11.ilovepdf.com/v1/process', 'https://api11.ilovepdf.com/v1/process'],
    ['https://api.iloveimg.com/v1/start/cropimage', 'https://api.iloveimg.com/v1/start/cropimage'],
  ])('sends the token for %s', async (url, expected) => {
    const { calls, result } = callWith({ propsValue: { url: { url } } });
    await expect(result).resolves.toBeDefined();
    expect(calls.at(-1)).toMatchObject({ url: expected, headers: { Authorization: 'Bearer jwt-1' } });
  });

  it.each([
    'https://files.example.com/a.pdf',
    'http://files.example.com/a.pdf',
    'https://api.ilovepdf.com.evil.io/v1/x',
    'https://notilovepdf.com/x',
  ])('calls %s without asking for or sending a token', async (url) => {
    const { calls, result } = callWith({ propsValue: { url: { url } } });
    await expect(result).resolves.toMatchObject({ status: 200, body: { ok: true } });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(url);
    expect(calls[0].headers).toEqual({});
  });

  const refused = [
    'http://api.ilovepdf.com/v1/x',
    'https://api.ilovepdf.com:8443/v1/x',
    'https://user:pass@api.ilovepdf.com/v1/x',
    'https://api.ilovepdf.com./v1/x',
    '//evil.io/v1',
    'ftp://files.example.com/x',
    '',
  ];
  it.each(refused)('refuses "%s"', async (url) => {
    const { calls, result } = callWith({ propsValue: { url: { url } } });
    await expect(result).rejects.toThrow(/full URL under/);
    expect(calls).toHaveLength(0);
  });
  it.each(refused)('returns the refusal of "%s" as output when asked to', async (url) => {
    const { calls, result } = callWith({ propsValue: { url: { url }, failsafe: true } });
    await expect(result).resolves.toMatchObject({ response: { status: 0, body: expect.stringMatching(/full URL under/) } });
    expect(calls).toHaveLength(0);
  });

  it('returns the vendor error with the request body when asked to', async () => {
    const { result } = callWith({
      propsValue: { url: { url: 'signature' }, method: 'POST', body_type: 'json', body: { data: { a: 1 } }, failsafe: true },
      routes: [{ method: 'POST', match: () => true, status: 422, body: { error: 'x' } }],
    });
    await expect(result).resolves.toMatchObject({ response: { status: 422, body: { error: 'x' } } });
  });

  it('passes lists, numbers and text bodies on unchanged', async () => {
    const { calls, result } = callWith({
      propsValue: { url: { url: 'signature' }, method: 'POST', queryParams: { ids: [1, 2], page: 2 }, body_type: 'raw', body: { data: 'plain text' } },
      routes: [{ method: 'POST', match: () => true, body: {} }],
    });
    await result;
    expect(calls.at(-1)).toMatchObject({ query: { ids: [1, 2], page: 2 }, body: 'plain text' });
  });
});
