import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { afterEach, expect, test, vi } from 'vitest';
import { youtrackCustomApiCall } from '../src/lib/actions/custom-api-call';

function stubHttp(): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request: HttpRequest) => {
    seen.push(request);
    return { status: 200, headers: {}, body: {} };
  });
  return seen;
}

function run({ url, baseUrl, failsafe }: { url: string; baseUrl: string; failsafe?: boolean }): Promise<unknown> {
  const auth = { type: 'CUSTOM_AUTH', props: { baseUrl, apiToken: 'perm:token' } };
  const propsValue = { url: { url }, method: 'GET', headers: {}, queryParams: {}, body: {}, failsafe };
  return Promise.resolve(Reflect.apply(youtrackCustomApiCall.run, youtrackCustomApiCall, [{ auth, propsValue }]));
}

afterEach(() => vi.restoreAllMocks());

test.each([
  { url: '/issues', baseUrl: 'https://example.youtrack.cloud', sent: 'https://example.youtrack.cloud/api/issues' },
  { url: '/issues', baseUrl: 'https://example.com/youtrack', sent: 'https://example.com/youtrack/api/issues' },
  { url: 'https://example.youtrack.cloud/api/issues', baseUrl: 'https://example.youtrack.cloud', sent: 'https://example.youtrack.cloud/api/issues' },
  { url: 'https://example.youtrack.cloud/hub/api/rest/users', baseUrl: 'https://example.youtrack.cloud', sent: 'https://example.youtrack.cloud/hub/api/rest/users' },
  { url: 'http://youtrack.example.test/api/issues', baseUrl: 'http://youtrack.example.test', sent: 'http://youtrack.example.test/api/issues' },
])('sends the token to the YouTrack server for $url', async ({ url, baseUrl, sent }) => {
  const seen = stubHttp();
  await run({ url, baseUrl });
  expect(seen[0].url).toBe(sent);
  expect(seen[0].headers?.['Authorization']).toBe('Bearer perm:token');
});

test.each(['https://other.example.test/', 'https://example.youtrack.cloud.other.test/', 'https://example.youtrack.cloud@other.test/'])(
  'calls %s without the token',
  async (url) => {
    const seen = stubHttp();
    await run({ url, baseUrl: 'https://example.youtrack.cloud' });
    expect(seen[0].url).toBe(url);
    expect(seen[0].headers?.['Authorization']).toBeUndefined();
  }
);

test('refuses to send the token over http when the connection uses https', async () => {
  const seen = stubHttp();
  await expect(run({ url: 'http://example.youtrack.cloud/api/issues', baseUrl: 'https://example.youtrack.cloud' })).rejects.toThrow(
    'Your YouTrack token is not sent over http.'
  );
  expect(seen).toHaveLength(0);
});

test('returns the http refusal as output when Return Error as Output is on', async () => {
  const seen = stubHttp();
  const output = await run({ url: 'http://example.youtrack.cloud/api/issues', baseUrl: 'https://example.youtrack.cloud', failsafe: true });
  expect(JSON.stringify(output)).toContain('Your YouTrack token is not sent over http.');
  expect(seen).toHaveLength(0);
});
