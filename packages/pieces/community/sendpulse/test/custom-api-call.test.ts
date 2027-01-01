import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { sendpulseCustomApiCall } from '../src/lib/actions/custom-api-call';
import { clearSendPulseTokenCache } from '../src/lib/common/client';

const AUTH = { type: 'CUSTOM_AUTH', props: { clientId: 'id-a', clientSecret: 'secret-a' } };

function stubHttp(): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    seen.push(request);
    const body = request.url.endsWith('/oauth/access_token') ? { access_token: 'token', expires_in: 3600 } : [];
    return { status: 200, headers: {}, body };
  });
  return seen;
}

function run({ url, failsafe }: { url: string; failsafe?: boolean }): Promise<unknown> {
  const propsValue = { url: { url }, method: 'GET', headers: {}, queryParams: {}, body: {}, failsafe };
  return Promise.resolve(Reflect.apply(sendpulseCustomApiCall.run, sendpulseCustomApiCall, [{ auth: AUTH, propsValue }]));
}

beforeEach(() => clearSendPulseTokenCache());
afterEach(() => vi.restoreAllMocks());

test.each(['http://api.sendpulse.com/addressbooks', 'https://user:pass@api.sendpulse.com/', 'https://'])('refuses %s before any request', async (url) => {
  const seen = stubHttp();
  await expect(run({ url })).rejects.toThrow('a full URL under https://api.sendpulse.com');
  expect(await run({ url, failsafe: true })).toMatchObject({ response: { status: 0 } });
  expect(seen).toHaveLength(0);
});

test.each(['https://example.test/addressbooks', 'http://example.test/', 'https://api.sendpulse.com.example.test/', 'https://api.sendpulse.com@example.test/'])('calls %s without the token', async (url) => {
  const seen = stubHttp();
  await run({ url });
  expect(seen).toHaveLength(1);
  expect(seen[0].url).toBe(url);
  expect(seen[0].headers?.['Authorization']).toBeUndefined();
});

test.each(['/addressbooks', 'addressbooks', 'https://api.sendpulse.com/addressbooks'])('sends the token to the SendPulse API for %s', async (url) => {
  const seen = stubHttp();
  await run({ url });
  expect(seen[1].url).toBe('https://api.sendpulse.com/addressbooks');
  expect(seen[1].headers?.['Authorization']).toBe('Bearer token');
});
