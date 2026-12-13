import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { klaviyoCustomApiCallAction } from '../src/lib/actions/custom-api-call';
import { klaviyoTransport } from '../src/lib/common/client';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function run({ url, headers, failsafe }: { url: string; headers?: Record<string, string>; failsafe?: boolean }): Promise<unknown> {
  return klaviyoCustomApiCallAction.run(
    Object.assign(Object.create(null), {
      auth: { type: AppConnectionType.SECRET_TEXT, secret_text: 'pk_test' },
      propsValue: { method: HttpMethod.GET, url: { url }, headers: headers ?? {}, queryParams: {}, failsafe: failsafe ?? false },
      files: {},
    }),
  );
}

describe('klaviyo custom api call', () => {
  test('has no Follow redirects option', () => {
    expect(Object.keys(klaviyoCustomApiCallAction.props)).not.toContain('followRedirects');
  });

  test('sends the key only to a.klaviyo.com/api through the verified TLS dispatcher, with redacted bodies, a revision the user sets and never a user Authorization', async () => {
    const dispatcher = { name: 'verified-tls-agent' };
    vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue(dispatcher);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { data: [] } });
    await run({ url: '/lists', headers: { Authorization: 'Bearer stolen', revision: '1999-01-01' } });
    const [request, options] = sendRequest.mock.calls[0];
    expect(request.url).toBe('https://a.klaviyo.com/api/lists');
    expect(request.headers).toEqual({ Authorization: 'Klaviyo-API-Key pk_test', revision: '1999-01-01', accept: 'application/vnd.api+json' });
    expect(request.followRedirects).toBe(false);
    expect(request.redactBodyInErrors).toBe(true);
    expect(options).toEqual({ dispatcher });
  });

  test('refuses other hosts and dot segments', async () => {
    vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue(undefined);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');
    await expect(run({ url: 'https://evil.example.com/api/lists' })).rejects.toThrow('must start with https://a.klaviyo.com/api/');
    await expect(run({ url: '/lists/../../x' })).rejects.toThrow('"." or ".."');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test('a path copied with its /api prefix still goes to a.klaviyo.com/api once', async () => {
    vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue(undefined);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { data: [] } });
    await run({ url: '/api/profiles' });
    await run({ url: 'apiary' });
    expect(sendRequest.mock.calls.map(([request]) => request.url)).toEqual(['https://a.klaviyo.com/api/profiles', 'https://a.klaviyo.com/api/apiary']);
  });

  test('refuses protocol-relative, userinfo and encoded dot-segment URLs', async () => {
    vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue(undefined);
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');
    await expect(run({ url: '//evil.example.com/api/lists' })).rejects.toThrow();
    await expect(run({ url: 'https://user@a.klaviyo.com/api/lists' })).rejects.toThrow();
    await expect(run({ url: '/lists/%2e%2e/accounts' })).rejects.toThrow('"." or ".."');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test('with failsafe on, a failing request returns an output', async () => {
    vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue(undefined);
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    await expect(run({ url: '/lists' })).rejects.toThrow('socket hang up');
    await expect(run({ url: '/lists', failsafe: true })).resolves.toBeDefined();
  });
});
