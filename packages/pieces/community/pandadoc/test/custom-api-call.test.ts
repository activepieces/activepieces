import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { pandadocCustomApiCall } from '../src/lib/actions/custom-api-call';
import { createMockActionContext } from '../../../framework/src/lib/test';

const BASE = 'https://api.pandadoc.com/public/v1';

afterEach(() => {
  vi.restoreAllMocks();
});

function run({ url, propsValue }: { url: string; propsValue?: Record<string, unknown> }): Promise<unknown> {
  return pandadocCustomApiCall.run({
    ...createMockActionContext({ propsValue: { method: HttpMethod.GET, url: { url }, ...propsValue } }),
    auth: { type: AppConnectionType.SECRET_TEXT, secret_text: ' key_test ' },
  });
}

function mockHttp() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
}

describe('pandadoc custom api call', () => {
  test.each([
    ['/documents', `${BASE}/documents`],
    [`${BASE}/documents`, `${BASE}/documents`],
    ['https://api.pandadoc.com/public/v2/logs', 'https://api.pandadoc.com/public/v2/logs'],
    ['//evil.example.com/x', `${BASE}//evil.example.com/x`],
    ['HTTPS://evil.example.com/x', `${BASE}/HTTPS://evil.example.com/x`],
  ])('sends the API key for %s', async (url, sentTo) => {
    const sendRequest = mockHttp();
    await run({ url });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({ url: sentTo, headers: { Authorization: 'API-Key key_test' } });
    expect(new URL(sentTo).hostname).toBe('api.pandadoc.com');
  });

  test.each([
    'https://files.example.com/a.pdf',
    'http://files.example.com/a.pdf',
    'https://api.pandadoc.com.evil.example.com/public/v1/documents',
    'https://api.pandadoc.com@evil.example.com/x',
  ])('calls %s without the API key', async (url) => {
    const sendRequest = mockHttp();
    await run({ url });
    expect(sendRequest.mock.calls[0][0].url).toBe(url);
    expect(JSON.stringify(sendRequest.mock.calls[0][0])).not.toContain('key_test');
  });

  test.each([
    'http://api.pandadoc.com/public/v1/documents',
    'https://api.pandadoc.com:8443/public/v1/documents',
    'https://user:pass@api.pandadoc.com/public/v1/documents',
    'https://',
  ])('refuses %s, and returns the error as output when asked to', async (url) => {
    const sendRequest = mockHttp();
    await expect(run({ url })).rejects.toThrow('https://api.pandadoc.com');
    await expect(run({ url, propsValue: { failsafe: true } })).resolves.toEqual({
      response: { status: 0, body: expect.stringContaining('https://api.pandadoc.com') },
      request: { body: undefined },
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });

  test('builds the request like the shared Custom API Call', async () => {
    const sendRequest = mockHttp();
    await run({
      url: '/documents',
      propsValue: { method: HttpMethod.POST, headers: { 'X-List': ['a', 'b'] }, queryParams: { tag: ['a', 'b'] }, body_type: 'raw', body: { data: 'plain text' }, followRedirects: true },
    });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({
      headers: { 'X-List': ['a', 'b'] },
      queryParams: { tag: ['a', 'b'] },
      body: 'plain text',
      followRedirects: true,
    });
  });
});
