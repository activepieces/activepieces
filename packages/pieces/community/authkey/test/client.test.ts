import { HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authkeyClient, AUTHKEY_API_URL, AUTHKEY_WHATSAPP_URL } from '../src/lib/common/client';
import { API_KEY, httpError, mockHttp, okResponse, requestOf } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authkeyClient.buildQuery', () => {
  it('drops empty values and stringifies the rest', () => {
    expect(
      authkeyClient.buildQuery({ query: { a: 'x', b: '', c: undefined, d: null, e: 0, f: 1, g: false } })
    ).toEqual({ a: 'x', e: '0', f: '1', g: 'false' });
  });
});

describe('authkeyClient.parseBody', () => {
  it('parses JSON strings', () => {
    expect(authkeyClient.parseBody({ body: '{"LogID":"abc","Message":"Submitted Successfully"}' })).toEqual({
      LogID: 'abc',
      Message: 'Submitted Successfully',
    });
  });

  it('wraps plain text and handles empty bodies', () => {
    expect(authkeyClient.parseBody({ body: 'Submitted' })).toEqual({ response: 'Submitted' });
    expect(authkeyClient.parseBody({ body: '  ' })).toEqual({});
    expect(authkeyClient.parseBody({ body: { ok: true } })).toEqual({ ok: true });
  });
});

describe('authkeyClient.get', () => {
  it('sends a GET with the trimmed key as the authkey param', async () => {
    const spy = mockHttp().mockResolvedValueOnce(okResponse({ body: '{"ok":1}' }));
    const result = await authkeyClient.get({ apiKey: `  ${API_KEY} `, query: { mobile: '9876543210', sid: '' } });
    expect(result).toEqual({ ok: 1 });
    const request = requestOf({ spy });
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe(AUTHKEY_API_URL);
    expect(request.queryParams).toEqual({ authkey: API_KEY, mobile: '9876543210' });
  });

  it('does not let a query value replace the authkey', async () => {
    const spy = mockHttp().mockResolvedValueOnce(okResponse({ body: {} }));
    await authkeyClient.get({ apiKey: API_KEY, query: { authkey: 'other' } });
    expect(requestOf({ spy }).queryParams).toEqual({ authkey: API_KEY });
  });

  it('refuses a blank key before sending', async () => {
    const spy = mockHttp();
    await expect(authkeyClient.get({ apiKey: '   ', query: {} })).rejects.toThrow('has no API key');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('authkeyClient.postJson', () => {
  it('sends the raw key as Basic auth and strips empty fields', async () => {
    const spy = mockHttp().mockResolvedValueOnce(okResponse({ body: {} }));
    await authkeyClient.postJson({
      apiKey: API_KEY,
      body: { mobile: '1', wid: '', bodyValues: {}, headerValues: { headerFileName: undefined, headerData: 'https://a.pdf' } },
    });
    const request = requestOf({ spy });
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe(AUTHKEY_WHATSAPP_URL);
    expect(request.headers?.['Authorization']).toBe(`Basic ${API_KEY}`);
    expect(request.body).toEqual({ mobile: '1', headerValues: { headerData: 'https://a.pdf' } });
  });
});

describe('error messages', () => {
  it('explains a rejected key', async () => {
    mockHttp().mockRejectedValueOnce(httpError({ status: 401, body: 'Unauthorized' }));
    await expect(authkeyClient.get({ apiKey: API_KEY, query: {} })).rejects.toThrow(
      'Authkey rejected the API key (HTTP 401). Reconnect with the Authkey from My Account > Profile'
    );
  });

  it('includes the status and body for other failures', async () => {
    mockHttp().mockRejectedValueOnce(httpError({ status: 400, body: '{"Message":"Template not found"}' }));
    await expect(authkeyClient.get({ apiKey: API_KEY, query: {} })).rejects.toThrow(
      'Authkey could not process the request (HTTP 400): {"Message":"Template not found"}. Check that the template ID'
    );
  });

  it('explains a network failure', async () => {
    mockHttp().mockRejectedValueOnce(new Error('fetch failed'));
    await expect(authkeyClient.get({ apiKey: API_KEY, query: {} })).rejects.toThrow('Could not reach Authkey: fetch failed.');
  });

  it('never echoes the API key', async () => {
    mockHttp().mockRejectedValueOnce(httpError({ status: 400, body: `bad key ${API_KEY}` }));
    const error = await authkeyClient.get({ apiKey: API_KEY, query: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(API_KEY);
    expect(String(error)).toContain('bad key ***');
  });
});
