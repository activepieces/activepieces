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
    'api4.successfactors.com:443',
    'api4.successfactors.com:443/odata/v2',
    'api4.successfactors.com:8443',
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
    [1499, '1 second'],
    [400, '400 milliseconds'],
    [1, '1 millisecond'],
    [1600, '2 seconds'],
  ])('words a %i ms timeout as %s', (timeoutMs, duration) => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new DOMException('This operation was aborted', 'AbortError'),
      timeoutMs,
    });
    expect(error.message).toBe(`SAP SuccessFactors did not answer within ${duration}. Try again later.`);
  });

  it.each([
    ['ConnectTimeoutError', 'UND_ERR_CONNECT_TIMEOUT'],
    ['HeadersTimeoutError', 'UND_ERR_HEADERS_TIMEOUT'],
    ['BodyTimeoutError', 'UND_ERR_BODY_TIMEOUT'],
  ])('maps the undici %s to the timeout message', (name, code) => {
    const byName = Object.assign(new Error('Timeout Error'), { name });
    const byCode = Object.assign(new Error('Timeout Error'), { code });
    for (const cause of [byName, byCode]) {
      const error = successFactorsHttp.toSuccessFactorsError({ error: new TypeError('fetch failed', { cause }), timeoutMs: 0 });
      expect(error.message).toBe('SAP SuccessFactors did not answer in time. Try again later.');
    }
    const timed = successFactorsHttp.toSuccessFactorsError({
      error: new TypeError('fetch failed', { cause: byName }),
      timeoutMs: 15_000,
    });
    expect(timed.message).toBe('SAP SuccessFactors did not answer within 15 seconds. Try again later.');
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

  it('gives a 401 advice that also fits a connection being created', () => {
    const error = successFactorsHttp.toSuccessFactorsError({
      error: new HttpError('[redacted]', { status: 401, responseBody: 'Invalid SAML assertion' }),
    });
    expect(error.message).toContain('Check the connection fields; for a saved connection, reconnect it.');
    expect(error.message).not.toContain('Reconnect the SAP SuccessFactors connection.');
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
