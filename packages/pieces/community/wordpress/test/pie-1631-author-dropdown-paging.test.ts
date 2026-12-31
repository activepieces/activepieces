import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { auth, mockHttp, optionsOf } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1631 author dropdown pages past 100 users', () => {
  it('requests every page', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '2' }, body: [{ id: 1, name: 'a' }] }));
    const result = await optionsOf(wordpressCommon.authors)({ auth });
    expect(sent.length).toBe(2);
    expect(sent[1].queryParams?.['page']).toBe('2');
    expect(result.options.length).toBe(2);
  });

  it('stops on an empty page', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '5' }, body: [] }));
    await optionsOf(wordpressCommon.authors)({ auth });
    expect(sent.length).toBe(1);
  });

  it('tags dropdown stops on an empty page', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '5' }, body: [] }));
    await optionsOf(wordpressCommon.tags)({ auth });
    expect(sent.length).toBe(1);
  });
});
