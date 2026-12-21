import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { auth, mockHttp, optionsOf } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('dropdown page cap is surfaced', () => {
  for (const key of DROPDOWN_KEYS) {
    it(`${key} notes a cut list`, async () => {
      const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '50' }, body: [{ id: 1, name: 'a', title: { rendered: 'a' } }] }));
      const result = await optionsOf(wordpressCommon[key])({ auth });
      expect(sent.length).toBe(20);
      expect(result.placeholder).toContain('from an earlier step');
    });
  }

  it('tags shows no note when all pages fit', async () => {
    mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '2' }, body: [{ id: 1, name: 'a' }] }));
    const result = await optionsOf(wordpressCommon.tags)({ auth });
    expect(result.placeholder).toBeUndefined();
  });
});

const DROPDOWN_KEYS: ('tags' | 'categories' | 'featured_media' | 'authors' | 'post')[] = ['tags', 'categories', 'featured_media', 'authors', 'post'];
