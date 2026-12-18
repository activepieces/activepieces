import { describe, expect, it } from 'vitest';
import { urlOf } from '../src/lib/actions/custom-api-call';

describe('Custom API Call url guard', () => {
  it('joins relative paths onto the API base', () => {
    expect(urlOf({ url: '/stores' })).toBe('https://api.lemonsqueezy.com/v1/stores');
    expect(urlOf({ url: 'stores/1' })).toBe('https://api.lemonsqueezy.com/v1/stores/1');
  });

  it('accepts absolute URLs under the API base', () => {
    expect(urlOf({ url: 'https://api.lemonsqueezy.com/v1/stores' })).toBe('https://api.lemonsqueezy.com/v1/stores');
    expect(urlOf({ url: '/stores?page[number]=2' })).toContain('/v1/stores?page');
  });

  it('rejects URLs that would send the key elsewhere', () => {
    for (const bad of [
      'https://evil.com/v1',
      'https://api.lemonsqueezy.com/other',
      '/../x',
      '/%2e%2e/x',
      'https://user:p@api.lemonsqueezy.com/v1/x',
      'http://api.lemonsqueezy.com/v1/x',
    ]) {
      expect(() => urlOf({ url: bad })).toThrow(/must/);
    }
  });

  it('requires a url', () => {
    expect(() => urlOf({})).toThrow(/URL is required/);
  });
});
