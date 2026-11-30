import { ApFile, AppConnectionType } from '@activepieces/pieces-framework';
import { HttpError } from '@activepieces/pieces-common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { xpost } from '../src/index';
import { createPost } from '../src/lib/actions/create-post';
import { deletePost } from '../src/lib/actions/delete-post';
import { getPost } from '../src/lib/actions/get-post';
import { listPosts } from '../src/lib/actions/list-posts';
import { postFailed } from '../src/lib/triggers/post-failed';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: {
      sendRequest: (...args: unknown[]) => sendRequest(...args),
    },
  };
});

const AUTH = { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' };

function ok({ body }: { body: unknown }) {
  return { status: 200, headers: {}, body };
}

function call<T>({ fn, context }: { fn: (ctx: never) => Promise<T>; context: Record<string, unknown> }): Promise<T> {
  return Reflect.apply(fn, undefined, [{ auth: AUTH, ...context }]);
}

function requestAt({ index }: { index: number }) {
  return sendRequest.mock.calls[index][0];
}

function memoryStore() {
  const values = new Map<string, unknown>();
  return {
    get: async (key: string) => values.get(key),
    put: async (key: string, value: unknown) => {
      values.set(key, value);
      return value;
    },
    delete: async (key: string) => {
      values.delete(key);
    },
  };
}

beforeEach(() => {
  sendRequest.mockReset();
});

describe('piece', () => {
  it('registers every action and trigger', () => {
    expect(Object.keys(xpost.actions()).sort()).toEqual(
      ['create_post', 'custom_api_call', 'delete_post', 'get_post', 'get_post_metrics', 'list_accounts', 'list_posts'].sort(),
    );
    expect(Object.keys(xpost.triggers()).sort()).toEqual(['post_failed', 'post_published']);
  });
});

describe('create post', () => {
  it('posts now with no time', async () => {
    sendRequest.mockResolvedValueOnce(ok({ body: { id: 'p1', status: 'processing', publishes: 'now' } }));
    const result = await call({
      fn: createPost.run,
      context: { propsValue: { accounts: ['x:somebody'], caption: 'hi', when: 'now' } },
    });
    expect(requestAt({ index: 0 }).url).toBe('https://xpost.to/api/v1/posts');
    expect(requestAt({ index: 0 }).body).toEqual({ social_accounts: ['x:somebody'], caption: 'hi' });
    expect(result).toMatchObject({ id: 'p1', status: 'processing', needs_approval: false });
  });

  it('sends the queue keyword and the draft flag', async () => {
    sendRequest.mockResolvedValue(ok({ body: { id: 'p1', status: 'scheduled' } }));
    await call({ fn: createPost.run, context: { propsValue: { accounts: ['a'], caption: 'c', when: 'next_slot' } } });
    await call({ fn: createPost.run, context: { propsValue: { accounts: ['a'], caption: 'c', when: 'draft' } } });
    expect(requestAt({ index: 0 }).body.scheduled_at).toBe('next_slot');
    expect(requestAt({ index: 1 }).body.is_draft).toBe(true);
    expect(requestAt({ index: 1 }).body.scheduled_at).toBeUndefined();
  });

  it('refuses Schedule without a time before calling xpost', async () => {
    await expect(
      call({ fn: createPost.run, context: { propsValue: { accounts: ['a'], caption: 'c', when: 'at_time' } } }),
    ).rejects.toThrow('Scheduled Time');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('uploads files then links, and attaches them in that order', async () => {
    sendRequest
      .mockResolvedValueOnce(ok({ body: { id: 'm-file', kind: 'image' } }))
      .mockResolvedValueOnce(ok({ body: { id: 'm-url', kind: 'image' } }))
      .mockResolvedValueOnce(ok({ body: { id: 'p1', status: 'scheduled' } }));
    await call({
      fn: createPost.run,
      context: {
        propsValue: {
          accounts: ['a'],
          caption: 'c',
          when: 'at_time',
          scheduledAt: '2026-12-01T09:00:00Z',
          mediaFiles: [{ file: new ApFile('a.png', Buffer.from('png')), altText: 'A cat' }],
          mediaUrls: ['https://example.com/b.jpg', '  '],
        },
      },
    });
    expect(requestAt({ index: 0 }).body).toBeInstanceOf(FormData);
    expect(requestAt({ index: 0 }).body.get('alt_text')).toBe('A cat');
    expect(requestAt({ index: 1 }).body).toEqual({ url: 'https://example.com/b.jpg' });
    expect(requestAt({ index: 2 }).body).toMatchObject({
      media_ids: ['m-file', 'm-url'],
      scheduled_at: '2026-12-01T09:00:00Z',
    });
  });

  it('sends a file over 4 MB through an upload slot', async () => {
    sendRequest
      .mockResolvedValueOnce(ok({ body: { ticket: 't1', url: 'https://bucket.example.com/', fields: { key: 'u/1' } } }))
      .mockResolvedValueOnce(ok({ body: '' }))
      .mockResolvedValueOnce(ok({ body: { id: 'm-big', kind: 'video' } }))
      .mockResolvedValueOnce(ok({ body: { id: 'p1', status: 'scheduled' } }));
    await call({
      fn: createPost.run,
      context: {
        propsValue: {
          accounts: ['a'],
          caption: 'c',
          when: 'now',
          mediaFiles: [{ file: new ApFile('clip.mp4', Buffer.alloc(5 * 1024 * 1024)) }],
        },
      },
    });
    expect(requestAt({ index: 0 }).url).toBe('https://xpost.to/api/v1/media/ticket');
    expect(requestAt({ index: 1 }).url).toBe('https://bucket.example.com/');
    expect(requestAt({ index: 1 }).authentication).toBeUndefined();
    expect(requestAt({ index: 2 }).body).toEqual({ ticket: 't1' });
    expect(requestAt({ index: 3 }).body.media_ids).toEqual(['m-big']);
  });

  it('passes on what xpost said when it refuses', async () => {
    sendRequest.mockRejectedValueOnce(
      new HttpError({}, {
        status: 422,
        responseBody: { error: 'Blocked by guardrails', violations: [{ rule: 'words', detail: 'Mentions a competitor' }] },
      }),
    );
    await expect(
      call({ fn: createPost.run, context: { propsValue: { accounts: ['a'], caption: 'c', when: 'now' } } }),
    ).rejects.toThrow('xpost answered 422: Blocked by guardrails Mentions a competitor');
  });
});

describe('reads', () => {
  it('flattens a receipt and drops the link of a taken-down post', async () => {
    sendRequest.mockResolvedValueOnce(
      ok({
        body: {
          post_id: 'p1',
          post_status: 'partial',
          approval_url: 'https://xpost.to/approve/p1',
          data: [
            { id: 'd1', social_account_id: 'a-x', status: 'success', platform_post_url: 'https://x.com/a/1' },
            { id: 'd2', social_account_id: 'a-bs', status: 'success', platform_post_url: 'https://bsky.app/b', taken_down_at: '2026-12-01T10:00:00Z' },
            { id: 'd3', social_account_id: 'a-ig', status: 'failed', error: 'OAuthException 190', plain_reason: 'The Instagram login has expired.' },
          ],
        },
      }),
    );
    sendRequest.mockResolvedValueOnce(
      ok({
        body: {
          data: [
            { id: 'a-x', platform: 'x', username: 'somebody' },
            { id: 'a-bs', platform: 'bluesky', username: 'somebody.bsky.social' },
            { id: 'a-ig', platform: 'instagram', username: 'somestudio' },
          ],
        },
      }),
    );
    const result = await call({ fn: getPost.run, context: { propsValue: { postId: 'p1' } } });
    expect(result).toMatchObject({ status: 'partial', post_urls: 'https://x.com/a/1', failed_platforms: 'instagram' });
    expect(result.deliveries[2]).toMatchObject({ platform: 'instagram', username: 'somestudio', error: 'The Instagram login has expired.' });
  });

  it('clamps the limit and joins statuses', async () => {
    sendRequest.mockResolvedValueOnce(ok({ body: { data: [] } }));
    await call({ fn: listPosts.run, context: { propsValue: { statuses: ['failed', 'partial'], limit: 500 } } });
    expect(requestAt({ index: 0 }).queryParams).toEqual({ limit: '100', status: 'failed,partial' });
  });

  it('reports an unscheduled post as not deleted', async () => {
    sendRequest.mockResolvedValueOnce(ok({ body: { id: 'p1', deleted: false, unscheduled: true, status: 'draft', message: 'It is a draft now.' } }));
    const result = await call({ fn: deletePost.run, context: { propsValue: { postId: 'p1' } } });
    expect(result).toEqual({ post_id: 'p1', deleted: false, unscheduled: true, status: 'draft', message: 'It is a draft now.' });
  });
});

describe('post failed trigger', () => {
  it('fires only for posts that appear after it was switched on, once each', async () => {
    const store = memoryStore();
    sendRequest.mockResolvedValueOnce(ok({ body: { data: [{ id: 'old', status: 'failed' }] } }));
    await call({ fn: postFailed.onEnable, context: { store } });

    sendRequest
      .mockResolvedValueOnce(ok({ body: { data: [{ id: 'new', status: 'failed' }, { id: 'old', status: 'failed' }] } }))
      .mockResolvedValueOnce(ok({ body: { data: [] } }))
      .mockResolvedValueOnce(ok({ body: { post_id: 'new', post_status: 'failed', data: [] } }));
    const first = await call({ fn: postFailed.run, context: { store } });
    expect(first.map((event) => event.id)).toEqual(['new']);

    sendRequest.mockResolvedValueOnce(ok({ body: { data: [{ id: 'new', status: 'failed' }, { id: 'old', status: 'failed' }] } }));
    const second = await call({ fn: postFailed.run, context: { store } });
    expect(second).toEqual([]);
  });
});
