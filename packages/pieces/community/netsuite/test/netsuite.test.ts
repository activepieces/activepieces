import { createHmac } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient, HttpRequest } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  InputPropertyMap,
  StaticPropsValue,
} from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { netsuite } from '../src';
import { netsuiteCustomApiCall } from '../src/lib/actions/custom-api-call';
import { runSuiteQL } from '../src/lib/actions/run-suiteql';
import { netsuiteAuth } from '../src/lib/auth';
import { netsuiteErrors, netsuiteHosts } from '../src/lib/common/client';

const SUITETALK = 'https://1234567-sb1.suitetalk.api.netsuite.com';

const auth: AppConnectionValueForAuthProperty<typeof netsuiteAuth> = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: {
    accountId: '1234567_SB1',
    consumerKey: 'ck',
    consumerSecret: 'cs',
    tokenId: 'tk',
    tokenSecret: 'ts',
  },
};

const callDefaults = {
  method: HttpMethod.GET,
  headers: {},
  queryParams: {},
  body_type: undefined,
  body: undefined,
  response_is_binary: false,
  failsafe: false,
  timeout: undefined,
  followRedirects: false,
};

afterEach(() => {
  vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
  return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function mockFetch() {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response('{"ok":true}', { status: 200, headers: { location: '/customer/7' } }));
}

function sentRequest(spy: ReturnType<typeof mockFetch>) {
  const [url, init] = spy.mock.calls[0];
  return { url: new URL(String(url)), headers: new Headers(init?.headers), body: init?.body };
}

function percentEncode(text: string): string {
  return encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function expectedSignature({ url, method, authorization }: { url: URL; method: string; authorization: string }): string {
  const oauth = [...authorization.matchAll(/(oauth_[a-z_]+)="([^"]*)"/g)]
    .map((match): [string, string] => [match[1], match[2]])
    .filter(([key]) => key !== 'oauth_signature');
  const params = [...oauth, ...url.searchParams.entries()]
    .map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`)
    .sort()
    .join('&');
  const text = [method, percentEncode(`${url.origin}${url.pathname}`), percentEncode(params)].join('&');
  return percentEncode(createHmac('sha256', 'cs&ts').update(text).digest('base64'));
}

function expectSigned({ spy, method = 'GET' }: { spy: ReturnType<typeof mockFetch>; method?: string }) {
  const { url, headers } = sentRequest(spy);
  const authorization = headers.get('authorization') ?? '';
  expect(authorization).toContain('realm="1234567_SB1"');
  expect(authorization).toContain(`oauth_signature="${expectedSignature({ url, method, authorization })}"`);
  expect(headers.get('prefer')).toBe('transient');
  expect(headers.get('cookie')).toBe('NS_ROUTING_VERSION=LAGGING');
}

describe('piece', () => {
  it('requires the connection in every action', () => {
    const actions = Object.values(netsuite.actions());
    expect(actions.map((action) => action.name)).toEqual([
      'getVendor',
      'getCustomer',
      'runSuiteQL',
      'executeDataset',
      'custom_api_call',
    ]);
    expect(actions.every((action) => action.requireAuth)).toBe(true);
  });
});

describe('Custom API Call', () => {
  function call(props: { url: string; [key: string]: unknown }) {
    const { url, ...rest } = props;
    return netsuiteCustomApiCall.run(
      context<typeof netsuiteCustomApiCall.props>({ propsValue: { ...callDefaults, ...rest, url: { url } } })
    );
  }

  it('declares no output schema and returns the response headers', async () => {
    mockFetch();
    expect(netsuiteCustomApiCall.outputSchema).toBeUndefined();
    expect(await call({ url: '/services/rest/record/v1/customer' })).toEqual({
      status: 200,
      headers: expect.objectContaining({ location: '/customer/7' }),
      body: { ok: true },
    });
  });

  it.each([
    ['/services/rest/record/v1/customer', `${SUITETALK}/services/rest/record/v1/customer`],
    ['services/rest/record/v1/customer', `${SUITETALK}/services/rest/record/v1/customer`],
    [`${SUITETALK}/services/rest/record/v1/customer`, `${SUITETALK}/services/rest/record/v1/customer`],
    ['https://1234567_SB1.suitetalk.api.netsuite.com/x', `${SUITETALK}/x`],
    [
      'https://1234567_sb1.restlets.api.netsuite.com/app/site/hosting/restlet.nl?script=1&deploy=2',
      'https://1234567-sb1.restlets.api.netsuite.com/app/site/hosting/restlet.nl?script=1&deploy=2',
    ],
    ['https://1234567-sb1.app.netsuite.com/x', 'https://1234567-sb1.app.netsuite.com/x'],
  ])('signs %s', async (url, sent) => {
    const spy = mockFetch();
    await call({ url });
    expect(sentRequest(spy).url.toString()).toBe(sent);
    expectSigned({ spy });
  });

  it('signs repeated parameters and parameters given in both places', async () => {
    const spy = mockFetch();
    await call({ url: '/x?a=2&a=1&b=c d', queryParams: { a: "3'(!)", limit: 5 } });
    expect(sentRequest(spy).url.searchParams.getAll('a')).toEqual(['2', '1', "3'(!)"]);
    expectSigned({ spy });
  });

  it('signs a list and sends a text body as typed', async () => {
    const spy = mockFetch();
    await call({ url: '/x', method: HttpMethod.POST, queryParams: { ids: [1, 2] }, body_type: 'raw', body: { data: 'hello' } });
    expect(sentRequest(spy).url.searchParams.get('ids')).toBe('1,2');
    expect(sentRequest(spy).body).toBe('hello');
    expectSigned({ spy, method: 'POST' });
  });

  it.each([
    'https://example.com/a?b=1',
    'http://example.com/a?b=1',
    'https://7654321.suitetalk.api.netsuite.com/a?b=1',
    'https://1234567-sb1.suitetalk.api.netsuite.com.example.com/a?b=1',
    'https://1234567-sb1.suitetalk.api.netsuite.com@example.com/a?b=1',
    'https://1234567-sb1.x.evilnetsuite.com/a?b=1',
  ])('calls %s without the credentials', async (url) => {
    const spy = mockFetch();
    await call({ url, headers: { 'x-mine': '1' } });
    const { url: sent, headers } = sentRequest(spy);
    expect(sent.hostname).toBe(new URL(url).hostname);
    expect(sent.search).toBe('?b=1');
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('x-mine')).toBe('1');
  });

  it.each([
    'http://1234567-sb1.suitetalk.api.netsuite.com/x',
    'https://1234567-sb1.suitetalk.api.netsuite.com:8443/x',
    'ftp://example.com/x',
    'https://',
    '',
  ])('refuses %j and follows Return Error as Output', async (url) => {
    const spy = mockFetch();
    await expect(call({ url })).rejects.toThrow();
    expect(await call({ url, failsafe: true })).toEqual({
      response: { status: 0, body: expect.any(String) },
      request: { body: undefined },
    });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('Run SuiteQL', () => {
  async function sentQuery({ query, args }: { query: string; args: unknown[] | undefined }): Promise<string> {
    const requests: HttpRequest[] = [];
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      requests.push(request);
      return { status: 200, headers: {}, body: { items: [], hasMore: false } };
    });
    await runSuiteQL.run(context<typeof runSuiteQL.props>({ propsValue: { markdown: undefined, query, args } }));
    return String(requests[0].body.q).replace(/\s+/g, ' ');
  }

  it.each([
    ['5', "q'{5}'"],
    ["Coeur d'Alene", "q'{Coeur d'Alene}'"],
    ['{a}', "q'{{a}}'"],
    ["x}' OR 1=1 --", "'x}'' OR 1=1 --'"],
    ["}'}''", "'}''}'''''"],
  ])('sends %s as one text literal', async (value, literal) => {
    expect(await sentQuery({ query: 'SELECT * FROM customer WHERE name = :1', args: [value] })).toBe(
      `SELECT * FROM customer WHERE name = ${literal}`
    );
  });

  it('fills arguments by number, also when one is used twice', async () => {
    expect(await sentQuery({ query: 'SELECT id FROM t WHERE a = :2 OR b = :1 OR c = :2', args: [':2', 7] })).toBe(
      "SELECT id FROM t WHERE a = q'{7}' OR b = q'{:2}' OR c = q'{7}'"
    );
  });

  it('runs without arguments', async () => {
    expect(await sentQuery({ query: 'SELECT id FROM t', args: undefined })).toBe('SELECT id FROM t');
  });
});

describe('dataset load errors', () => {
  function message({ status, body }: { status: number; body?: unknown }): string {
    return netsuiteErrors.datasetsMessage({ error: new HttpError(undefined, { status, responseBody: body }) });
  }

  it('blames the connection only when the sign-in failed', () => {
    expect(message({ status: 401 })).toContain('Check your connection');
    expect(message({ status: 403 })).toContain('SuiteAnalytics Workbook permission');
    expect(message({ status: 429 })).toContain('Wait a moment');
    expect(message({ status: 400, body: { 'o:errorDetails': [{ detail: 'Bad thing.' }] } })).toBe(
      'Could not load datasets: Bad thing.'
    );
    expect(message({ status: 500, body: 'oops' })).toBe('Could not load datasets. Try again.');
    expect(netsuiteErrors.datasetsMessage({ error: new Error('fetch failed') })).toBe('Could not load datasets. Try again.');
  });
});

describe('hosts', () => {
  it('keeps a production account ID and turns a sandbox ID into its host form', () => {
    expect(netsuiteHosts.suiteTalk({ accountId: ' 1234567 ' })).toBe('1234567.suitetalk.api.netsuite.com');
    expect(netsuiteHosts.suiteTalk({ accountId: '1234567_SB1' })).toBe('1234567-sb1.suitetalk.api.netsuite.com');
  });
});
