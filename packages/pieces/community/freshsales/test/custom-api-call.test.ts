import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { freshsalesCustomApiCall } from '../src/lib/actions/custom-api-call';

const API = 'https://acme.myfreshworks.com/crm/sales/api';
const KEY_HEADER = 'Token token=key_test';

afterEach(() => {
  vi.restoreAllMocks();
});

function run({ url, propsValue }: { url: string; propsValue?: Record<string, unknown> }): Promise<unknown> {
  return freshsalesCustomApiCall.run({
    ...createMockActionContext({ propsValue: { method: HttpMethod.GET, url: { url }, ...propsValue } }),
    auth: { type: AppConnectionType.BASIC_AUTH, username: 'acme', password: ' key_test ' },
  });
}

function mockHttp() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: { 'x-request-id': 'r1' }, body: { ok: true } });
}

function sentRequest(spy: ReturnType<typeof mockHttp>): HttpRequest {
  return spy.mock.calls[0][0];
}

describe('freshsales custom api call', () => {
  test.each([
    { url: '/contacts/1', sent: `${API}/contacts/1` },
    { url: ' contacts/1 ', sent: `${API}/contacts/1` },
    { url: `${API}/contacts/1`, sent: `${API}/contacts/1` },
    { url: 'https://ACME.myfreshworks.com/crm/sales/settings', sent: 'https://ACME.myfreshworks.com/crm/sales/settings' },
    { url: 'http://acme.myfreshworks.com/crm/sales/api/contacts/1', sent: `${API}/contacts/1` },
    { url: '//evil.example.com/x', sent: `${API}//evil.example.com/x` },
  ])('sends the key over https to the connected account for "$url"', async ({ url, sent }) => {
    const spy = mockHttp();
    await run({ url });
    expect(sentRequest(spy)).toMatchObject({ url: sent, headers: { Authorization: KEY_HEADER } });
    expect(new URL(sentRequest(spy).url).origin).toBe('https://acme.myfreshworks.com');
  });

  test.each([
    'https://files.example.com/a.png',
    'http://files.example.com/a.png',
    'https://acme.myfreshworks.com.evil.example.com/crm/sales/api/contacts',
    'https://acme.myfreshworks.com@evil.example.com/contacts',
    'https://user:pass@acme.myfreshworks.com/crm/sales/api/contacts',
    'https://acme.myfreshworks.com:8443/crm/sales/api/contacts',
    'http://acme.myfreshworks.com:8080/crm/sales/api/contacts',
  ])('calls %s without the key', async (url) => {
    const spy = mockHttp();
    await run({ url });
    expect(sentRequest(spy).url).toBe(url);
    expect(JSON.stringify(sentRequest(spy))).not.toContain('key_test');
  });

  test('an unusable URL fails the step, or returns the error when Return Error as Output is on', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(run({ url: 'https://' })).rejects.toThrow();
    await expect(run({ url: 'https://', propsValue: { failsafe: true } })).resolves.toMatchObject({ response: { status: 0 } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('passes text bodies and list values on unchanged', async () => {
    const spy = mockHttp();
    const propsValue = { method: HttpMethod.POST, body_type: 'raw', body: { data: '42' }, queryParams: { ids: [1, 2] }, headers: { 'X-Tags': ['a', 'b'] } };
    await run({ url: '/contacts', propsValue });
    expect(sentRequest(spy)).toMatchObject({ body: '42', queryParams: { ids: [1, 2] }, headers: { 'X-Tags': ['a', 'b'] } });
  });

  test('returns the response headers and has no fixed output schema', async () => {
    mockHttp();
    await expect(run({ url: '/contacts' })).resolves.toEqual({ status: 200, headers: { 'x-request-id': 'r1' }, body: { ok: true } });
    expect(freshsalesCustomApiCall.outputSchema).toBeUndefined();
  });
});
