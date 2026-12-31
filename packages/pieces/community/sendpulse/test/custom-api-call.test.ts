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

function run({ url }: { url: string }): Promise<unknown> {
  const propsValue = { url: { url }, method: 'GET', headers: {}, queryParams: {}, body: {} };
  return Promise.resolve(Reflect.apply(sendpulseCustomApiCall.run, sendpulseCustomApiCall, [{ auth: AUTH, propsValue }]));
}

beforeEach(() => clearSendPulseTokenCache());
afterEach(() => vi.restoreAllMocks());

test.each(['https://example.test/addressbooks', 'http://api.sendpulse.com/addressbooks', 'https://api.sendpulse.com.example.test/', 'https://user:pass@api.sendpulse.com/'])('refuses %s before any request', async (url) => {
  const seen = stubHttp();
  await expect(run({ url })).rejects.toThrow('The URL must be on https://api.sendpulse.com');
  expect(seen).toHaveLength(0);
});

test.each(['/addressbooks', 'addressbooks', 'https://api.sendpulse.com/addressbooks'])('sends the token to the SendPulse API for %s', async (url) => {
  const seen = stubHttp();
  await run({ url });
  expect(seen[1].url).toBe('https://api.sendpulse.com/addressbooks');
  expect(seen[1].headers?.['Authorization']).toBe('Bearer token');
});
