import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { formbricksCustomApiCall } from '../src/lib/actions/custom-api-call';
import { formBricksAuth } from '../src/lib/common/auth';

const CLOUD = 'https://app.formbricks.com';
const SELF_HOSTED = 'http://192.168.1.10:3000';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function connection(appUrl: string): AppConnectionValueForAuthProperty<typeof formBricksAuth> {
  return { type: AppConnectionType.CUSTOM_AUTH, props: { appUrl, apiKey: 'test-key' } };
}

function mockFetch(response: () => Response) {
  const spy = vi.fn(async (_url: string, _init: RequestInit) => response());
  vi.stubGlobal('fetch', spy);
  return spy;
}

function call({ url, appUrl = CLOUD, ...rest }: { url: string; appUrl?: string } & Record<string, unknown>) {
  return formbricksCustomApiCall.run({
    ...createMockActionContext({ propsValue: { method: HttpMethod.GET, url: { url }, followRedirects: false, ...rest } }),
    auth: connection(appUrl),
  });
}

function sent(spy: ReturnType<typeof mockFetch>) {
  const [url, init] = spy.mock.calls[0];
  return { url, init, headers: new Headers(init.headers) };
}

const ok = () => new Response('{"data":[]}', { status: 200, headers: { 'content-type': 'application/json' } });

describe('Custom API Call', () => {
  it.each([
    { appUrl: CLOUD, url: '/management/surveys', expected: `${CLOUD}/api/v1/management/surveys` },
    { appUrl: CLOUD, url: ` ${CLOUD}/api/v2/me `, expected: `${CLOUD}/api/v2/me` },
    { appUrl: CLOUD, url: 'http://app.formbricks.com/api/v2/me', expected: `${CLOUD}/api/v2/me` },
    { appUrl: SELF_HOSTED, url: '/management/surveys', expected: `${SELF_HOSTED}/api/v1/management/surveys` },
    { appUrl: SELF_HOSTED, url: `${SELF_HOSTED}/api/v2/me`, expected: `${SELF_HOSTED}/api/v2/me` },
    { appUrl: 'http://surveys.example.com', url: 'https://surveys.example.com/api/v2/me', expected: 'https://surveys.example.com/api/v2/me' },
    { appUrl: CLOUD, url: '//evil.example.com/x', expected: `${CLOUD}/api/v1//evil.example.com/x` },
  ])('sends the API key to $expected', async ({ appUrl, url, expected }) => {
    const spy = mockFetch(ok);
    await call({ url, appUrl });
    expect(sent(spy).url).toBe(expected);
    expect(sent(spy).headers.get('x-api-key')).toBe('test-key');
  });

  it.each([
    'https://files.example.com/a.png',
    'https://app.formbricks.com.evil.example.com/x',
    'https://app.formbricks.com@evil.example.com/x',
    'http://files.example.com/a.png',
  ])('calls %s without the API key', async (url) => {
    const spy = mockFetch(ok);
    await call({ url });
    expect(sent(spy).url).toContain('example.com');
    expect(JSON.stringify(spy.mock.calls)).not.toContain('test-key');
  });

  it('joins lists in query parameters and headers', async () => {
    const spy = mockFetch(ok);
    await call({ url: '/management/responses', queryParams: { ids: [1, 2] }, headers: { 'x-list': ['a', 'b'] } });
    expect(new URL(sent(spy).url).searchParams.get('ids')).toBe('1,2');
    expect(sent(spy).headers.get('x-list')).toBe('a, b');
  });

  it('sends an uploaded file with the type of its name', async () => {
    const spy = mockFetch(ok);
    await call({
      url: '/management/storage',
      method: HttpMethod.POST,
      body_type: 'form_data',
      body: { data: [{ fieldName: 'file', fieldType: 'file', fileFieldValue: { filename: 'a.png', data: Buffer.from('png') } }] },
    });
    expect(String(sent(spy).init.body)).toContain('Content-Type: image/png');
  });

  it('returns status, headers and body', async () => {
    mockFetch(ok);
    expect(await call({ url: '/management/surveys' })).toEqual({ status: 200, headers: { 'content-type': 'application/json' }, body: { data: [] } });
  });

  it.each([
    { followRedirects: true, redirect: 'follow' },
    { followRedirects: false, redirect: 'manual' },
  ])('passes Follow redirects $followRedirects through', async ({ followRedirects, redirect }) => {
    const spy = mockFetch(ok);
    await call({ url: '/management/surveys', followRedirects });
    expect(sent(spy).init.redirect).toBe(redirect);
  });

  it('reports an invalid URL as output when Return Error as Output is on', async () => {
    const spy = mockFetch(ok);
    expect(await call({ url: 'https://', failsafe: true })).toMatchObject({ response: { status: 0 } });
    await expect(call({ url: 'https://' })).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });
});
