import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dynamicsCustomApiCall } from '../src/lib/actions/custom-api-call';

const BASE = 'https://orgx.crm.dynamics.com/api/data/v9.2';
const RECORD_URL = `${BASE}/accounts(6f3c6d2a-4b1e-ef11-8406-000d3a4f1234)`;

function mockHttp(respond: () => unknown = () => undefined): HttpRequest[] {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    requests.push(request);
    return { status: 200, headers: { 'odata-entityid': RECORD_URL }, body: respond() };
  });
  return requests;
}

function call({ url, ...rest }: { url: string; [key: string]: unknown }, authProps: Record<string, unknown> = {}) {
  return dynamicsCustomApiCall.run({
    auth: { access_token: 'secret-token', props: { hostUrl: 'https://orgx.crm.dynamics.com', ...authProps } },
    propsValue: { url: { url }, method: 'GET', ...rest },
  } as never);
}

describe('custom api call', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['an encoded FetchXML query', '/accounts?fetchXml=%3Cfetch%20count%3D%2250%22%3E%3Centity%20name%3D%22account%22%2F%3E%3C%2Ffetch%3E'],
    ['dots and slashes in a filter', "/accounts?$filter=contains(name,'a/../b')"],
    ['a backslash in a filter', "/accounts?$filter=contains(name,'a\\b')"],
  ])('allows %s', async (_label, url) => {
    const requests = mockHttp();
    await call({ url });
    expect(requests).toHaveLength(1);
    expect(new URL(requests[0].url).pathname).toBe('/api/data/v9.2/accounts');
    expect(new URL(requests[0].url).search).toBe(new URL(`${BASE}${url}`).search);
  });

  it.each([
    '/../../../other',
    '/%2e%2e/other?x=1',
    '/a%2f..%2fb',
    '/a\\b',
    'https://evil.example.com/api/data/v9.2/accounts',
    'https://orgx.crm.dynamics.com.evil.example.com/api/data/v9.2/accounts',
    'https://other.crm.dynamics.com/api/data/v9.2/accounts',
    'https://other.api.crm.dynamics.com/api/data/v9.2/accounts',
    'https://orgx.api.crm4.dynamics.com/api/data/v9.2/accounts',
    'https://orgx.crm.dynamics.com/main.aspx?x=/api/data/',
  ])('refuses %s before any request', async (url) => {
    const requests = mockHttp();
    await expect(call({ url })).rejects.toThrow(/The URL/);
    expect(requests).toHaveLength(0);
  });

  it.each([
    ['https://orgx.crm.dynamics.com', 'https://orgx.api.crm.dynamics.com/api/data/v9.2/accounts'],
    ['https://orgx.api.crm4.dynamics.com', 'https://orgx.crm4.dynamics.com/api/data/v9.2/accounts'],
    ['https://orgx.crm.microsoftdynamics.us', 'https://orgx.api.crm.microsoftdynamics.us/api/data/v9.2/accounts'],
  ])('lets a connection to %s call %s', async (hostUrl, url) => {
    const requests = mockHttp();
    await call({ url }, { hostUrl });
    expect(requests[0].url).toBe(url);
  });

  it('sends lists as comma-separated text and other values as before', async () => {
    const requests = mockHttp();
    await call({ url: '/accounts', queryParams: { $select: ['name', 'accountid'], $top: 5, $filter: null }, headers: { Prefer: ['a', 'b'], authorization: 'x' } });
    expect(requests[0].queryParams).toEqual({ $select: 'name,accountid', $top: '5' });
    expect(requests[0].headers).toEqual({ Prefer: 'a,b', Authorization: 'Bearer secret-token' });
  });

  it('returns a refused URL as output when Return Error as Output is on', async () => {
    const requests = mockHttp();
    const output = await call({ url: 'https://evil.example.com/x', failsafe: true });
    expect(output).toMatchObject({ response: { status: 0, body: expect.stringContaining('The URL must be under') } });
    expect(requests).toHaveLength(0);
  });

  it('names an untrusted certificate instead of only saying fetch failed', async () => {
    const cause = Object.assign(new Error('self-signed certificate'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
    mockHttp(() => {
      throw new TypeError('fetch failed', { cause });
    });
    await expect(call({ url: '/accounts' })).rejects.toThrow(/certificate.*not trusted \(DEPTH_ZERO_SELF_SIGNED_CERT\)/);
  });

  it('passes other errors through unchanged', async () => {
    const failure = new TypeError('fetch failed', { cause: Object.assign(new Error('no host'), { code: 'ENOTFOUND' }) });
    mockHttp(() => {
      throw failure;
    });
    await expect(call({ url: '/accounts' })).rejects.toBe(failure);
  });

  it('exposes the new record address from the response headers', async () => {
    mockHttp();
    const output = await call({ url: '/accounts', method: 'POST' });
    const field = dynamicsCustomApiCall.outputSchema?.fields.find((item) => item.key === 'recordUrl');
    expect(field?.value).toBe('headers.odata-entityid');
    expect(output).toMatchObject({ headers: { 'odata-entityid': RECORD_URL } });
  });
});
