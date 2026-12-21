import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getWordPressPost } from '../src/lib/actions/get-post.action';
import { auth, mockHttp, runAction } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1626 home page in maintenance mode', () => {
  it('get post works when the home page answers 503', async () => {
    const sent = mockHttp((req) => {
      if (!req.url.includes('/wp-json')) throw new Error('503');
      return { status: 200, headers: {}, body: { id: 5 } };
    });
        await expect(runAction({ action: getWordPressPost, propsValue: { id: 5 } })).resolves.toBeDefined();
    expect(sent.every((r) => r.url.includes('/wp-json'))).toBe(true);
  });
});
