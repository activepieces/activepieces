import '../src';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { auth, mockHttp, optionsOf } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

describe('PIE-1629 post dropdown on an empty site', () => {
  it('stops after one request when total pages is 0', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '0' }, body: [] }));
    const result = await optionsOf(wordpressCommon.post)({ auth });
    expect(sent.length).toBe(1);
    expect(result.options).toEqual([]);
  });

  it('stops when the header is missing', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: [{ id: 1, title: { rendered: 'a' } }] }));
    await optionsOf(wordpressCommon.post)({ auth });
    expect(sent.length).toBe(1);
  });

  it('reads all 3 pages', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: { 'x-wp-totalpages': '3' }, body: [{ id: 1, title: { rendered: 'a' } }] }));
    const result = await optionsOf(wordpressCommon.post)({ auth });
    expect(sent.length).toBe(3);
    expect(result.options.length).toBe(3);
  });

  it('shows the error as a placeholder instead of throwing', async () => {
    mockHttp(() => ({ status: 200, headers: {}, body: '<html>home</html>' }));
    const result = await optionsOf(wordpressCommon.post)({ auth });
    expect(result.disabled).toBe(true);
    expect(result.placeholder).toContain('Permalinks');
  });
});
