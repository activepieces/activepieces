import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { successFactorsHttp } from '../src/lib/common/http';

const API = 'https://api4.successfactors.com';

describe('successFactorsHttp.normalizeApiServerUrl', () => {
  it.each([
    ['https://api4.successfactors.com', API],
    ['  https://API4.successfactors.com/  ', API],
    ['api4.successfactors.com', API],
    ['https://api4.successfactors.com/odata/v2', API],
    ['https://api4.successfactors.com/odata/v2/', API],
    ['https://api17.sapsf.com', 'https://api17.sapsf.com'],
    ['https://api012.successfactors.eu', 'https://api012.successfactors.eu'],
    ['https://api55.sapsf.eu', 'https://api55.sapsf.eu'],
    ['https://api15.sapsf.cn', 'https://api15.sapsf.cn'],
    ['https://api-in10.hr.cloud.sap', 'https://api-in10.hr.cloud.sap'],
    ['https://api4preview.cert.sapsf.com', 'https://api4preview.cert.sapsf.com'],
    ['api4.successfactors.com:443', API],
    ['api4.successfactors.com:443/odata/v2', API],
    ['https://api4.successfactors.com:443', API],
  ])('accepts %s', (value, expected) => {
    expect(successFactorsHttp.normalizeApiServerUrl(value)).toBe(expected);
  });

  it.each([
    '',
    'http://api4.successfactors.com',
    'https://api4.successfactors.com.evil.io',
    'https://evilsuccessfactors.com',
    'https://api4.successfactors.com:8443',
    'https://user:pass@api4.successfactors.com',
    'https://api4.successfactors.com/oauth/token',
    'https://api4.successfactors.com?x=1',
    'https://10.0.0.1',
    'https://example.com',
    'ftp://api4.successfactors.com',
  ])('rejects %s', (value) => {
    expect(() => successFactorsHttp.normalizeApiServerUrl(value)).toThrow(/API Server URL/);
  });

  it.each([
    'api4.successfactors.com:8443',
    'api4.successfactors.com:80/odata/v2',
    'api4.successfactors.com:4430',
  ])('asks for https://<host> without the port in one message when a scheme-less host has a port: %s', (value) => {
    expect(() => successFactorsHttp.normalizeApiServerUrl(value)).toThrow(
      'API Server URL must not include a port. Enter it as https://<host> without the port, for example https://api4.successfactors.com.',
    );
  });
});

describe('successFactorsHttp.assertCustomApiUrl', () => {
  it.each([
    "/User('123')",
    "User('123')",
    '/PerPerson?$top=10',
    "/EmpEmployment?$filter=userId%20eq%20'123'",
    'https://api4.successfactors.com/odata/v2/User',
    'https://api4.successfactors.com/odata/v2',
  ])('accepts %s', (value) => {
    expect(() => successFactorsHttp.assertCustomApiUrl({ value, apiServerUrl: API })).not.toThrow();
  });

  it.each([
    'https://evil.example.com/odata/v2/User',
    'http://api4.successfactors.com/odata/v2/User',
    'https://api4.successfactors.com.evil.io/odata/v2/User',
    'https://api4.successfactors.com/oauth/token',
    'https://api4.successfactors.com/odata/v2/../../oauth/token',
    'https://api4.successfactors.com/odata/v2/%2e%2e/%2e%2e/oauth/token',
    'https://user@api4.successfactors.com/odata/v2/User',
    '//evil.example.com/odata/v2/User',
    '\\evil.example.com\\odata\\v2\\User',
    'javascript:alert(1)',
    '../oauth/token',
    '/%2e%2e/oauth/token',
    '/foo/%2E%2E/oauth/token',
    '/.\t./.\t./oauth/validate',
    '/.\n./oauth/token',
    '/.\r./oauth/token',
    '',
    undefined,
  ])('rejects %s', (value) => {
    expect(() => successFactorsHttp.assertCustomApiUrl({ value, apiServerUrl: API })).toThrow();
  });
});

describe('successFactorsHttp.encodeODataKey', () => {
  it('doubles apostrophes and percent-encodes reserved characters', () => {
    expect(successFactorsHttp.encodeODataKey("o'brien/a+b")).toBe("o''brien%2Fa%2Bb");
  });

  it('encodes email-style user IDs', () => {
    expect(successFactorsHttp.encodeODataKey('john@example.com')).toBe('john%40example.com');
  });

  it('rejects an empty user ID', () => {
    expect(() => successFactorsHttp.encodeODataKey('   ')).toThrow('User ID is required.');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('successFactorsHttp.toSuccessFactorsError', () => {
  it('maps a timeout abort to a clear message with the seconds', () => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new DOMException('This operation was aborted', 'AbortError'),
      timeoutMs: 30_000,
    });
    expect(error.message).toBe('SAP SuccessFactors did not answer within 30 seconds. Try again later.');
  });

  it.each([
    [1000, '1 second'],
    [1400, '1.4 seconds'],
    [1499, '1.5 seconds'],
    [400, '400 milliseconds'],
    [1, '1 millisecond'],
    [1600, '1.6 seconds'],
    [2000, '2 seconds'],
    [2500, '2.5 seconds'],
  ])('words a %i ms timeout as %s', (timeoutMs, duration) => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new DOMException('This operation was aborted', 'AbortError'),
      timeoutMs,
    });
    expect(error.message).toBe(`SAP SuccessFactors did not answer within ${duration}. Try again later.`);
  });

  it('says it could not connect for an undici connect timeout, without the request timeout', () => {
    const byName = Object.assign(new Error('Connect Timeout Error'), { name: 'ConnectTimeoutError' });
    const byCode = Object.assign(new Error('Connect Timeout Error'), { code: 'UND_ERR_CONNECT_TIMEOUT' });
    for (const cause of [byName, byCode]) {
      for (const timeoutMs of [0, 25_000]) {
        const error = successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed', { cause }), timeoutMs });
        expect(error.message).toBe(
          'Could not connect to SAP SuccessFactors in time. Check the API Server URL and try again.',
        );
      }
    }
  });

  it.each([
    ['HeadersTimeoutError', 'UND_ERR_HEADERS_TIMEOUT'],
    ['BodyTimeoutError', 'UND_ERR_BODY_TIMEOUT'],
  ])('maps the undici %s to a timeout message without a number', (name, code) => {
    const byName = Object.assign(new Error('Timeout Error'), { name });
    const byCode = Object.assign(new Error('Timeout Error'), { code });
    for (const cause of [byName, byCode]) {
      const error = successFactorsHttp.toSuccessFactorsError({
        error: new TypeError('fetch failed', { cause }),
        timeoutMs: 400_000,
      });
      expect(error.message).toBe('SAP SuccessFactors did not answer in time. Try again later.');
    }
  });

  it('names the request timeout only for its own abort, also when wrapped as a cause', () => {
    const timeoutCause = new DOMException('The operation timed out', 'TimeoutError');
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new TypeError('fetch failed', { cause: timeoutCause }),
      timeoutMs: 15_000,
    });
    expect(error.message).toBe('SAP SuccessFactors did not answer within 15 seconds. Try again later.');
  });

  it('names the network cause of any other fetch failure, and nothing else', () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND api44.successfactors.com'), { code: 'ENOTFOUND' });
    const error = successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed', { cause }) });
    expect(error.message).toBe('Could not reach SAP SuccessFactors: getaddrinfo ENOTFOUND api44.successfactors.com');
  });

  it('names a TLS failure and falls back to the cause code or a plain message', () => {
    const tls = Object.assign(new Error('certificate has expired'), { code: 'CERT_HAS_EXPIRED' });
    expect(successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed', { cause: tls }) }).message).toBe(
      'Could not reach SAP SuccessFactors: certificate has expired',
    );
    const codeOnly = Object.assign(new Error(''), { code: 'ECONNRESET' });
    expect(successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed', { cause: codeOnly }) }).message).toBe(
      'Could not reach SAP SuccessFactors: ECONNRESET',
    );
    expect(successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed') }).message).toBe(
      'Could not reach SAP SuccessFactors.',
    );
  });

  it('strips HTML and XML markup from a vendor body and collapses whitespace', () => {
    const html = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', {
        status: 502,
        responseBody: '<!DOCTYPE html><html><head><style>p { color: red; }</style><title>Bad Gateway</title></head>\n<body>\n  <h1>502</h1>  <p>Upstream   down</p></body></html>',
      }),
    });
    expect(html.message).toBe('SAP SuccessFactors request failed. (HTTP 502) SuccessFactors says: Bad Gateway 502 Upstream down');
    const xml = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', {
        status: 400,
        responseBody: '<?xml version="1.0"?><error><code>COE_PROPERTY_NOT_FOUND</code><message lang="en">Invalid property</message></error>',
      }),
    });
    expect(xml.message).toBe('SAP SuccessFactors rejected the request. (HTTP 400) SuccessFactors says: COE_PROPERTY_NOT_FOUND Invalid property');
  });

  it('decodes HTML and XML entities after stripping markup', () => {
    const xml = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', {
        status: 400,
        responseBody: '<error><code>COE_BAD</code><message>Value must be &lt; 100 &amp; &gt; 0 for &apos;admin&apos; &#39;x&#39; &quot;y&quot;</message></error>',
      }),
    });
    expect(xml.message).toBe(
      'SAP SuccessFactors rejected the request. (HTTP 400) SuccessFactors says: COE_BAD Value must be < 100 & > 0 for \'admin\' \'x\' "y"',
    );
    const html = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', {
        status: 503,
        responseBody: '<html><body><p>Service&nbsp;&nbsp;Unavailable &#65;&#x42;&#X43; &amp;lt; &#xD800; &#1114112;</p></body></html>',
      }),
    });
    expect(html.message).toBe(
      'SAP SuccessFactors request failed. (HTTP 503) SuccessFactors says: Service Unavailable ABC &lt; &#xD800; &#1114112;',
    );
  });

  it('reads the OData message from a JSON text body', () => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', {
        status: 404,
        responseBody: ' {"error":{"code":"COE_BAD","message":{"lang":"en-US","value":"Invalid property x"}}}',
      }),
    });
    expect(error.message).toBe(
      'SAP SuccessFactors could not find the requested resource. (HTTP 404) SuccessFactors says: Invalid property x (COE_BAD)',
    );
  });

  it.each([
    ['{not json', '{not json'],
    ['{"other":1}', '{"other":1}'],
  ])('falls back to the text of a JSON-looking body it cannot read: %s', (responseBody, expected) => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', { status: 400, responseBody }),
    });
    expect(error.message).toBe(`SAP SuccessFactors rejected the request. (HTTP 400) SuccessFactors says: ${expected}`);
  });

  it('keeps the vendor body on body, responseBody and status for the platform error details', () => {
    const responseBody = { error: { code: 'COE_BAD', message: { value: 'Bad' }, innererror: { detail: 'x' } } };
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', { status: 400, responseBody }),
    });
    expect(error).toBeInstanceOf(successFactorsHttp.SuccessFactorsApiError);
    expect(error).toMatchObject({ status: 400, body: responseBody, responseBody });
  });

  it('tells a run with a 401 to reconnect, then check the connection fields', () => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', { status: 401, responseBody: 'Invalid SAML assertion' }),
    });
    expect(error.message).toBe(
      'SAP SuccessFactors rejected the credentials. Reconnect the connection; if it still fails, check its company ID, API key, user ID, private key and certificate. (HTTP 401) SuccessFactors says: Invalid SAML assertion',
    );
  });

  it('truncates a long vendor message by code points without a lone surrogate', () => {
    const body = `${'a'.repeat(499)}${'\u{1F600}'.repeat(5)}`;
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', { status: 400, responseBody: body }),
    });
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(error.message)).toBe(false);
    expect(error.message).toContain(`${'a'.repeat(499)}\u{1F600}...`);
  });
});

describe('successFactorsHttp.apiCall', () => {
  it('does not export the internal request timeout', () => {
    expect(successFactorsHttp).not.toHaveProperty('REQUEST_TIMEOUT_MS');
  });

  it('tells the user to reconnect when the connection has no access token', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(
      successFactorsHttp.apiCall({ apiServerUrl: API, accessToken: '', method: HttpMethod.GET, path: '/oauth/validate' }),
    ).rejects.toThrow('Reconnect the SAP SuccessFactors connection');
    expect(send).not.toHaveBeenCalled();
  });

  it('maps its own timeout to the SuccessFactors timeout message', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    await expect(
      successFactorsHttp.apiCall({ apiServerUrl: API, accessToken: 't', method: HttpMethod.GET, path: '/x' }),
    ).rejects.toThrow('SAP SuccessFactors did not answer within 60 seconds');
  });
});
