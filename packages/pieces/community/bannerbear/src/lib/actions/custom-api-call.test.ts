import { describe, expect, it } from 'vitest';
import { customApiCallUtils } from './custom-api-call';

const resolve = ({ url, apiKey = 'v2-key' }: { url: string; apiKey?: string }) =>
  customApiCallUtils.resolveUrl({ value: { url }, apiKey });

describe('customApiCallUtils.resolveUrl', () => {
  it('resolves relative paths against the API version of the key', () => {
    expect(resolve({ url: '/images' })).toBe('https://api.bannerbear.com/v2/images');
    expect(resolve({ url: 'images', apiKey: 'bb_ak_v5_x' })).toBe(
      'https://api.bannerbear.com/v5/images'
    );
  });

  it.each([
    'https://api.bannerbear.com/v2/images',
    'https://sync.api.bannerbear.com/v2/images',
    'https://images.bannerbear.com/a.png',
  ])('allows %s', (url) => {
    expect(resolve({ url })).toBe(url);
  });

  it.each([
    'https://evilbannerbear.com/images',
    'https://api.bannerbear.com.evil.com/images',
    'http://api.bannerbear.com/v2/images',
    'https://user:pass@api.bannerbear.com/v2/images',
    'https://api.bannerbear.com:8443/v2/images',
    '//evil.com/images',
  ])('refuses %s', (url) => {
    expect(() => resolve({ url })).toThrow('bannerbear.com');
  });
});

describe('customApiCallUtils.requestHeaders', () => {
  const headers = { authorization: 'Bearer other', 'Content-TYPE': 'text/plain' };

  it('drops the caller content type for form data', () => {
    expect(
      customApiCallUtils.requestHeaders({ headers, bodyType: 'form_data', apiKey: ' key ' })
    ).toEqual({ Authorization: 'Bearer key' });
  });

  it('keeps the caller content type for json', () => {
    expect(
      customApiCallUtils.requestHeaders({ headers, bodyType: 'json', apiKey: 'key' })
    ).toEqual({ 'Content-TYPE': 'text/plain', Authorization: 'Bearer key' });
  });
});
