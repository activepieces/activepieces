import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockHttp, props, validate } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1628 plain http website URL', () => {
  it('validate refuses http:// without sending the password', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: [] }));
    const result = await validate({ auth: { ...props, website_url: 'http://blog.example.com' } });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('https://');
    expect(sent.length).toBe(0);
  });

  it('validate accepts a URL with a subdirectory path', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: [] }));
    expect((await validate({ auth: { ...props, website_url: 'https://blog.example.com/blog' } })).valid).toBe(true);
  });

  it('validate accepts https with a trailing slash', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: [] }));
    expect((await validate({ auth: { ...props, website_url: 'https://blog.example.com/' } })).valid).toBe(true);
  });
});
