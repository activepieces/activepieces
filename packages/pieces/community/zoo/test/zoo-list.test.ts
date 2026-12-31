import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { zooList } from '../src/lib/common/zoo-list';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('zooList.list', () => {
  test('sends one request with the limit when there is no offset', async () => {
    const send = mockPages({ pages: [{ items: [1, 2], next_page: 'a' }] });

    const result = await zooList.list({ token: 't', path: '/user/api-calls', limit: 2 });

    expect(result).toEqual({ items: [1, 2], next_page: 'a' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://api.zoo.dev/user/api-calls', queryParams: { limit: '2' } })
    );
  });

  test('skips the offset over two pages, then returns the next page', async () => {
    const send = mockPages({
      pages: [
        { items: [1, 2], next_page: 'a' },
        { items: [3], next_page: 'b' },
        { items: [4, 5], next_page: 'c' },
      ],
    });

    const result = await zooList.list({ token: 't', path: '/user/api-calls', limit: 2, offset: 3 });

    expect(result).toEqual({ items: [4, 5], next_page: 'c' });
    expect(send.mock.calls.map(([request]) => request.queryParams)).toEqual([
      { limit: '3' },
      { limit: '1', page_token: 'a' },
      { limit: '2', page_token: 'b' },
    ]);
  });

  test('returns no items when the offset is past the end', async () => {
    const send = mockPages({ pages: [{ items: [1, 2], next_page: null }] });

    const result = await zooList.list({ token: 't', path: '/user/api-calls', offset: 5 });

    expect(result).toEqual({ items: [], next_page: null });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

function mockPages({ pages }: { pages: { items: number[]; next_page: string | null }[] }) {
  const send = vi.spyOn(httpClient, 'sendRequest');
  pages.forEach((body) => send.mockResolvedValueOnce({ status: 200, headers: {}, body }));
  return send;
}
