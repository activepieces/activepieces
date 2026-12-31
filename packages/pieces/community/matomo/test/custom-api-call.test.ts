import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { afterEach, expect, test, vi } from 'vitest';
import { matomoCustomApiCall } from '../src/lib/actions/custom-api-call';

function stubHttp(): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    seen.push(request);
    return { status: 200, headers: {}, body: {} };
  });
  return seen;
}

function run({ url, domain }: { url: string; domain: string }): Promise<unknown> {
  const auth = { type: 'CUSTOM_AUTH', props: { domain, tokenAuth: 'token', siteId: '1' } };
  const propsValue = { url: { url }, method: 'GET', headers: {}, queryParams: {}, body: {} };
  return Promise.resolve(Reflect.apply(matomoCustomApiCall.run, matomoCustomApiCall, [{ auth, propsValue }]));
}

afterEach(() => vi.restoreAllMocks());

test.each([
  { url: '/index.php?module=API', domain: 'stats.example.test/index.php', sent: 'https://stats.example.test/index.php?module=API' },
  { url: 'https://stats.example.test/index.php', domain: 'https://stats.example.test', sent: 'https://stats.example.test/index.php' },
  { url: 'https://stats.example.test/index.php', domain: 'http://stats.example.test', sent: 'https://stats.example.test/index.php' },
])('sends the token to the Matomo server for $url', async ({ url, domain, sent }) => {
  const seen = stubHttp();
  await run({ url, domain });
  expect(seen[0].url).toBe(sent);
  expect(seen[0].headers?.['Authorization']).toBe('Bearer token');
});

test.each(['https://other.example.test/', 'https://stats.example.test.other.test/', 'https://stats.example.test@other.test/'])(
  'calls %s without the token',
  async (url) => {
    const seen = stubHttp();
    await run({ url, domain: 'https://stats.example.test' });
    expect(seen[0].url).toBe(url);
    expect(seen[0].headers?.['Authorization']).toBeUndefined();
  }
);
