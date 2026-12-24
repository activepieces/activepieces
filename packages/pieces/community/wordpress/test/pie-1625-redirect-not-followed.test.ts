import '../src';
import { HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressApi } from '../src/lib/common/client';
import { createWordPressPost } from '../src/lib/actions/create-post.action';
import { auth, mockHttp, validate, props, runAction } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

const redirect = { status: 301, headers: { location: 'https://www.blog.example.com/wp-json/wp/v2/posts' }, body: '' };

describe('PIE-1625 redirecting website URL', () => {
  it('request() does not follow redirects', async () => {
    const sent = mockHttp(() => ({ status: 201, headers: {}, body: { id: 1 } }));
    await wordpressApi.request({ auth, method: HttpMethod.POST, path: '/posts', body: {} });
    expect(sent[0].followRedirects).toBe(false);
  });

  it('a 3xx becomes an error naming the Location', async () => {
    mockHttp(() => redirect);
    await expect(
      wordpressApi.request({ auth, method: HttpMethod.POST, path: '/posts', body: {} }),
    ).rejects.toThrow('redirects to https://www.blog.example.com');
  });

  it('legacy Create Post fails clearly instead of reporting success', async () => {
    const sent = mockHttp(() => redirect);
        await expect(runAction({ action: createWordPressPost, propsValue: { title: 't', content: 'c' } })).rejects.toThrow('redirects to');
    expect(sent.every((r) => r.followRedirects === false)).toBe(true);
  });

  it('validate rejects a redirecting URL and names the target', async () => {
    mockHttp(() => redirect);
    const result = await validate({ auth: props });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('https://www.blog.example.com');
  });
});
