import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { fliqrAi } from '../src';
import { fliqrAuth } from '../src/lib/auth';
import { fliqrCustomApiCall } from '../src/lib/actions/custom-api-call';

const BASE = 'https://app.fliqr.ai/api';

const auth: AppConnectionValueForAuthProperty<typeof fliqrAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'test-token',
};

afterEach(() => {
  vi.restoreAllMocks();
});

function mockHttp() {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async () => ({ status: 200, headers: {}, body: {} }));
}

function firstRequest({ spy }: { spy: ReturnType<typeof mockHttp> }): HttpRequest {
  return spy.mock.calls[0][0];
}

function call({ url, followRedirects, failsafe }: { url: string; followRedirects?: boolean; failsafe?: boolean }) {
  return fliqrCustomApiCall.run({
    ...createMockActionContext({ propsValue: { method: HttpMethod.GET, url: { url }, followRedirects, failsafe } }),
    auth,
  });
}

describe('piece', () => {
  it('registers every action', () => {
    expect(Object.keys(fliqrAi.actions()).sort()).toEqual(['custom_api_call', 'get_fliqr_account_details', 'get_fliqr_account_flows']);
  });
});

describe('Custom API Call', () => {
  it.each(['/accounts/me', `${BASE}/accounts/me`, ` ${BASE}/accounts/me `])('sends the raw token for %s', async (url) => {
    const spy = mockHttp();
    await call({ url });
    expect(firstRequest({ spy })).toMatchObject({ url: `${BASE}/accounts/me`, headers: { 'X-ACCESS-TOKEN': 'test-token' } });
  });

  it.each([
    'https://files.example.com/a.png',
    'https://app.fliqr.ai.evil.example.com/x',
    'http://files.example.com/a.png',
  ])('calls %s without the token', async (url) => {
    const spy = mockHttp();
    await call({ url });
    expect(firstRequest({ spy }).url).toBe(url);
    expect(JSON.stringify(firstRequest({ spy }))).not.toContain('test-token');
  });

  it.each([' https://example.com/x', 'HTTPS://example.com/x'])('normalises %s', async (url) => {
    const spy = mockHttp();
    await call({ url });
    expect(firstRequest({ spy }).url).toBe('https://example.com/x');
  });

  it('never follows redirects on a call to Fliqr', async () => {
    const spy = mockHttp();
    await call({ url: '/accounts/me', followRedirects: true });
    expect(firstRequest({ spy }).followRedirects).toBe(false);
  });

  it.each([true, false])('keeps follow redirects %s on another host', async (followRedirects) => {
    const spy = mockHttp();
    await call({ url: 'https://files.example.com/a.png', followRedirects });
    expect(firstRequest({ spy }).followRedirects).toBe(followRedirects);
  });

  it.each([
    'http://app.fliqr.ai/api/accounts/me',
    'https://app.fliqr.ai:8443/x',
    'https://a:b@app.fliqr.ai/x',
    '//evil.example.com/x',
    'ftp://files.example.com/x',
  ])('refuses %s', async (url) => {
    const spy = mockHttp();
    await expect(call({ url })).rejects.toThrow('https://app.fliqr.ai.');
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns a refusal as output when Return Error as Output is on', async () => {
    const spy = mockHttp();
    const result = await call({ url: 'http://app.fliqr.ai/api/accounts/me', failsafe: true });
    expect(result).toHaveProperty('response');
    expect(result).toHaveProperty('request');
    expect(spy).not.toHaveBeenCalled();
  });
});
