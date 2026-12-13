import { describe, expect, it } from 'vitest';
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
