import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { httpClient, HttpError, HttpRequest } from '@activepieces/pieces-common';
import { createMockActionContext, createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { postiz } from '../src/index';
import { postizAuth, normalizeBaseUrl } from '../src/lib/common/auth';
import { aiCreateDraftPost } from '../src/lib/actions/ai-create-draft-post';
import { aiSchedulePost } from '../src/lib/actions/ai-schedule-post';
import { aiPublishPostNow } from '../src/lib/actions/ai-publish-post-now';
import { createPost } from '../src/lib/actions/create-post';
import { deletePost } from '../src/lib/actions/delete-post';
import { changePostStatus } from '../src/lib/actions/change-post-status';
import { getChannelSettings } from '../src/lib/actions/get-channel-settings';
import { listMedia } from '../src/lib/actions/list-media';
import { getPostAnalytics } from '../src/lib/actions/get-post-analytics';
import { newPost } from '../src/lib/triggers/new-post';
import { findAvailableSlot } from '../src/lib/actions/find-available-slot';
import { getPlatformAnalytics } from '../src/lib/actions/get-platform-analytics';
import { uploadFileFromUrl } from '../src/lib/actions/upload-file-from-url';
import { listPosts } from '../src/lib/actions/list-posts';
import { listIntegrations } from '../src/lib/actions/list-integrations';
import { postizCommon } from '../src/lib/common';
import { parseDate } from '../src/lib/common/post-body';

afterEach(() => vi.restoreAllMocks());

const API_KEY = 'pz_test_key';
const AUTH = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: { base_url: 'https://api.postiz.com/public/v1/', api_key: API_KEY },
};
const CHANNEL = { id: 'chan-1', name: 'My Bluesky', identifier: 'bluesky', disabled: false };
const MEDIA = { id: 'media-1', name: 'a.png', originalName: 'cover.png', path: 'https://uploads.postiz.com/a.png' };

function stubPostiz({ routes }: { routes: Route[] }): HttpRequest[] {
  const seen: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    seen.push(request);
    const route = routes.find((candidate) => candidate.method === request.method && request.url.endsWith(candidate.path)
      && (candidate.page === undefined || candidate.page === request.queryParams?.['page']));
    if (!route) {
      throw new Error(`unexpected ${request.method} ${request.url}`);
    }
    if (route.networkError) {
      throw new TypeError('fetch failed');
    }
    const status = route.status ?? 200;
    if (status >= 400) {
      throw new HttpError(request.body, { status, responseBody: route.body });
    }
    return { status, headers: {}, body: route.body };
  });
  return seen;
}

function actionContext({ propsValue }: { propsValue: Record<string, unknown> }) {
  return { ...createMockActionContext({ propsValue }), auth: AUTH };
}

function triggerContext({ store, isRepublish }: { store: Store; isRepublish?: boolean }) {
  return { ...createMockPollingTriggerContext({ propsValue: {} }), auth: AUTH, store, isRepublish };
}

function memoryStore(): Store & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, value);
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      return data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null;
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

async function validate({ baseUrl }: { baseUrl: string }) {
  const validator = postizAuth.validate;
  if (validator === undefined) {
    throw new Error('validate missing');
  }
  return validator({
    auth: { base_url: baseUrl, api_key: API_KEY },
    server: { apiUrl: '', publicUrl: '', token: '' },
  });
}

function bodyOf({ request }: { request: HttpRequest | undefined }): Record<string, unknown> {
  const body: unknown = request?.body;
  if (typeof body !== 'object' || body === null) {
    throw new Error('missing body');
  }
  return { ...body };
}

function firstPostItem({ request }: { request: HttpRequest | undefined }): Record<string, unknown> {
  const posts = bodyOf({ request })['posts'];
  if (!Array.isArray(posts)) {
    throw new Error('missing posts');
  }
  return { ...posts[0] };
}

function post({ id, state, publishDate }: { id: string; state: string; publishDate: string }) {
  return { id, content: 'hi', publishDate, releaseURL: null, state, integration: { id: CHANNEL.id, providerIdentifier: 'bluesky', name: 'My Bluesky' } };
}

describe('auth', () => {
  test('normalizes the base URL', () => {
    expect(normalizeBaseUrl({ baseUrl: ' example.com/api/public/v1// ' })).toBe('https://example.com/api/public/v1');
    expect(normalizeBaseUrl({ baseUrl: '' })).toBe('https://api.postiz.com/public/v1');
  });

  test('valid key hits is-connected with the raw key', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', body: { connected: true } }] });
    expect(await validate({ baseUrl: 'https://api.postiz.com/public/v1/' })).toEqual({ valid: true });
    expect(seen[0].url).toBe('https://api.postiz.com/public/v1/is-connected');
    expect(seen[0].headers?.['Authorization']).toBe(API_KEY);
  });

  test('403 shows the reason Postiz gives', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', status: 403, body: { msg: 'blocked by proxy' } }] });
    expect(await validate({ baseUrl: 'https://api.postiz.com/public/v1' })).toEqual({ valid: false, error: 'Postiz returned 403: blocked by proxy' });
  });

  test('a refused connection shows its code', async () => {
    const cause = Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' });
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new TypeError('fetch failed', { cause }));
    expect(await validate({ baseUrl: 'https://example.com' })).toEqual({ valid: false, error: 'Could not reach Postiz: fetch failed: ECONNREFUSED' });
  });

  test('401 is an invalid API key', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', status: 401, body: { message: 'nope' } }] });
    expect(await validate({ baseUrl: 'https://api.postiz.com/public/v1' })).toEqual({ valid: false, error: 'Invalid API key' });
  });

  test('500 shows the vendor message', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', status: 500, body: { message: 'database down' } }] });
    const result = await validate({ baseUrl: 'https://api.postiz.com/public/v1' });
    expect(JSON.stringify(result)).toContain('500');
    expect(JSON.stringify(result)).toContain('database down');
    expect(JSON.stringify(result)).not.toContain('Invalid API key');
  });

  test('network failure shows the network message', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', networkError: true }] });
    const result = await validate({ baseUrl: 'https://api.postiz.com/public/v1' });
    expect(JSON.stringify(result)).toContain('Could not reach Postiz: fetch failed');
  });
});

describe('piece metadata', () => {
  test('create_post is human only and every action except custom call has an output schema', () => {
    expect(createPost.audience).toBe('human');
    for (const [name, action] of Object.entries(postiz.actions())) {
      if (name !== 'custom_api_call') {
        expect(action.outputSchema, name).toBeDefined();
      }
    }
    expect(newPost.outputSchema).toBeDefined();
  });

  test('ai twins are ai only and not idempotent', () => {
    for (const action of [aiCreateDraftPost, aiSchedulePost, aiPublishPostNow, getChannelSettings]) {
      expect(action.audience).toBe('ai');
    }
    for (const action of [aiCreateDraftPost, aiSchedulePost, aiPublishPostNow]) {
      expect(action.aiMetadata?.idempotent).toBe(false);
    }
  });
});

describe('create post body', () => {
  test('draft sends date, tags, __type from the channel and media with id and path', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/media', body: { pages: 1, results: [MEDIA] } },
        { method: 'GET', path: '/integrations', body: [CHANNEL] },
        { method: 'POST', path: '/posts', body: [{ postId: 'post-1', integration: CHANNEL.id }] },
      ],
    });
    const result = await aiCreateDraftPost.run(actionContext({
      propsValue: { channel_id: CHANNEL.id, content: 'Hello', media: [MEDIA.path] },
    }));
    const request = seen.find((candidate) => candidate.method === 'POST');
    const body = bodyOf({ request });
    expect(body['type']).toBe('draft');
    expect(typeof body['date']).toBe('string');
    expect(body['tags']).toEqual([]);
    expect(body['shortLink']).toBe(false);
    const item = firstPostItem({ request });
    expect(item['integration']).toEqual({ id: CHANNEL.id });
    expect(item['settings']).toEqual({ __type: 'bluesky' });
    expect(item['value']).toEqual([{ content: 'Hello', image: [{ id: MEDIA.id, path: MEDIA.path }] }]);
    expect(result).toMatchObject({ post_id: 'post-1', integration_id: CHANNEL.id, type: 'draft' });
  });

  test('explicit __type is kept', async () => {
    const seen = stubPostiz({
      routes: [{ method: 'GET', path: '/integrations', body: [{ ...CHANNEL, id: 'x-1' }] }, { method: 'POST', path: '/posts', body: [{ postId: 'post-2', integration: 'x-1' }] }],
    });
    await aiPublishPostNow.run(actionContext({
      propsValue: { channel_id: 'x-1', content: 'Now', settings: '{"__type":"x","who_can_reply_post":"everyone"}' },
    }));
    expect(bodyOf({ request: seen[1] })['type']).toBe('now');
    expect(firstPostItem({ request: seen[1] })['settings']).toEqual({ __type: 'x', who_can_reply_post: 'everyone' });
  });

  test('schedule rejects a past date before any request', async () => {
    const seen = stubPostiz({ routes: [] });
    await expect(aiSchedulePost.run(actionContext({
      propsValue: { channel_id: CHANNEL.id, content: 'Later', publish_date: '2020-01-01T00:00:00Z' },
    }))).rejects.toThrow('must be in the future');
    expect(seen).toHaveLength(0);
  });

  test('schedule sends the given date', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/integrations', body: [CHANNEL] },
        { method: 'POST', path: '/posts', body: [{ postId: 'post-3', integration: CHANNEL.id }] },
      ],
    });
    const result = await aiSchedulePost.run(actionContext({
      propsValue: { channel_id: CHANNEL.id, content: 'Later', publish_date: '2099-01-01T09:00:00Z' },
    }));
    expect(bodyOf({ request: seen[1] })).toMatchObject({ type: 'schedule', date: '2099-01-01T09:00:00.000Z' });
    expect(result).toMatchObject({ publish_date: '2099-01-01T09:00:00.000Z' });
  });

  test('unknown media fails with a clear message and creates nothing', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/media', body: { pages: 1, results: [MEDIA] } }] });
    await expect(aiCreateDraftPost.run(actionContext({
      propsValue: { channel_id: CHANNEL.id, content: 'Hello', media: ['missing'] },
    }))).rejects.toThrow('Media not found');
    expect(seen.some((request) => request.method === 'POST')).toBe(false);
  });

  test('human create post as draft without a date still sends a date', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/integrations', body: [CHANNEL] },
        { method: 'POST', path: '/posts', body: [{ postId: 'post-4', integration: CHANNEL.id }] },
      ],
    });
    const result = await createPost.run(actionContext({
      propsValue: { type: 'draft', date: '2099-01-01T09:00:00.000Z', integration: CHANNEL.id, content: 'Hi', shortLink: false },
    }));
    expect(typeof bodyOf({ request: seen[1] })['date']).toBe('string');
    expect(result).toEqual({ postId: 'post-4', integration: CHANNEL.id });
  });

  test('human schedule without date is rejected', async () => {
    stubPostiz({ routes: [] });
    await expect(createPost.run(actionContext({
      propsValue: { type: 'schedule', integration: CHANNEL.id, content: 'Hi' },
    }))).rejects.toThrow('Publish Date is required');
  });
});

describe('path ids are encoded', () => {
  test('delete post', async () => {
    const seen = stubPostiz({ routes: [{ method: 'DELETE', path: '/posts/a%2Fb%3Fc', body: { id: 'a/b?c' } }] });
    await deletePost.run(actionContext({ propsValue: { postId: 'a/b?c' } }));
    expect(seen[0].url).toBe('https://api.postiz.com/public/v1/posts/a%2Fb%3Fc');
  });

  test('change post status refuses to schedule a published post', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [post({ id: 'p1', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' })] } }] });
    await expect(changePostStatus.run(actionContext({ propsValue: { post_id: 'p1', status: 'schedule' } }))).rejects.toThrow('already published');
    expect(seen.some((request) => request.method === 'PUT')).toBe(false);
  });

  test('change post status schedules a draft', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/posts', body: { posts: [post({ id: 'p2', state: 'DRAFT', publishDate: '2099-01-01T10:00:00.000Z' })] } },
        { method: 'PUT', path: '/posts/p2/status', body: { id: 'p2', state: 'QUEUE' } },
      ],
    });
    const result = await changePostStatus.run(actionContext({ propsValue: { post_id: 'p2', status: 'schedule' } }));
    expect(seen[1].body).toEqual({ status: 'schedule' });
    expect(result).toEqual({ id: 'p2', state: 'QUEUE' });
  });

  test('change post status', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'PUT', path: '/posts/p%2F1/status', body: { id: 'p/1', state: 'DRAFT' } },
        { method: 'GET', path: '/posts', body: { posts: [post({ id: 'p/1', state: 'QUEUE', publishDate: '2099-01-01T10:00:00.000Z' })] } },
      ],
    });
    const result = await changePostStatus.run(actionContext({ propsValue: { post_id: 'p/1', status: 'draft' } }));
    expect(seen[0].method).toBe('GET');
    expect(seen[1].url).toBe('https://api.postiz.com/public/v1/posts/p%2F1/status');
    expect(seen[1].body).toEqual({ status: 'draft' });
    expect(result).toEqual({ id: 'p/1', state: 'DRAFT' });
  });

  test('post analytics', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/analytics/post/x%23y', body: [] }] });
    await getPostAnalytics.run(actionContext({ propsValue: { postId: 'x#y', days: 7 } }));
    expect(seen[0].url).toBe('https://api.postiz.com/public/v1/analytics/post/x%23y');
  });

  test('channel settings maps output', async () => {
    stubPostiz({
      routes: [{
        method: 'GET',
        path: '/integration-settings/chan-1',
        body: { output: { rules: 'r', maxLength: 300, settings: 'none', tools: [{ methodName: 'm', description: 'd' }] } },
      }],
    });
    const result = await getChannelSettings.run(actionContext({ propsValue: { channel_id: 'chan-1' } }));
    expect(result).toEqual({ channel_id: 'chan-1', rules: 'r', max_length: 300, settings_schema: 'none', tools: [{ method_name: 'm', description: 'd' }] });
  });
});

describe('list media', () => {
  test('sends page and search, maps results', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/media', body: { pages: 3, results: [MEDIA] } }] });
    const result = await listMedia.run(actionContext({ propsValue: { page: 2, search: ' cover ' } }));
    expect(seen[0].queryParams).toEqual({ page: '2', search: 'cover' });
    expect(result).toMatchObject({ page: 2, pages: 3, results: [{ id: MEDIA.id, original_name: 'cover.png', path: MEDIA.path }] });
  });
});

describe('new published post trigger', () => {
  test('test returns the sample post when no post is published yet', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [] } }] });
    const result = await newPost.test(triggerContext({ store: memoryStore() }));
    expect(result).toEqual([newPost.sampleData]);
  });

  test('test returns real published posts when they exist', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [post({ id: 'live', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' })] } }] });
    const result = await newPost.test(triggerContext({ store: memoryStore() }));
    expect(result).toEqual([expect.objectContaining({ id: 'live', state: 'PUBLISHED' })]);
  });

  test('emits a post whose state flipped to PUBLISHED after an earlier poll', async () => {
    const store = memoryStore();
    const old = post({ id: 'old', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' });
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [old, post({ id: 'late', state: 'QUEUE', publishDate: '2026-11-18T09:00:00.000Z' })] } }] });
    await newPost.onEnable(triggerContext({ store }));
    vi.restoreAllMocks();

    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [old, post({ id: 'late', state: 'QUEUE', publishDate: '2026-11-18T09:00:00.000Z' })] } }] });
    expect(await newPost.run(triggerContext({ store }))).toEqual([]);
    vi.restoreAllMocks();

    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [old, post({ id: 'late', state: 'PUBLISHED', publishDate: '2026-11-18T09:00:00.000Z' })] } }] });
    const emitted = await newPost.run(triggerContext({ store }));
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ id: 'late', state: 'PUBLISHED' });
    vi.restoreAllMocks();

    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [old, post({ id: 'late', state: 'PUBLISHED', publishDate: '2026-11-18T09:00:00.000Z' })] } }] });
    expect(await newPost.run(triggerContext({ store }))).toEqual([]);
  });

  test('first run without stored state seeds instead of replaying history', async () => {
    const store = memoryStore();
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [post({ id: 'a', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' })] } }] });
    expect(await newPost.run(triggerContext({ store }))).toEqual([]);
    expect([...store.data.values()]).toEqual([[expect.stringMatching(/^a@/)]]);
  });

  test('a failed request leaves stored state untouched', async () => {
    const store = memoryStore();
    await store.put('postiz_new_post_seen_ids', ['a']);
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', status: 500, body: { message: 'boom' } }] });
    await expect(newPost.run(triggerContext({ store }))).rejects.toThrow();
    expect(store.data.get('postiz_new_post_seen_ids')).toEqual(['a']);
  });
});

describe('bug hunt fixes', () => {
  test('find available slot appends Z to an offset-less date', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/find-slot/chan-1', body: { date: '2026-11-19T16:00:00' } }] });
    expect(await findAvailableSlot.run(actionContext({ propsValue: { integration: 'chan-1' } }))).toEqual({ next_available_date: '2026-11-19T16:00:00Z' });
  });

  test('parseDate treats an offset-less date as UTC', () => {
    expect(parseDate({ value: '2099-01-01T09:00:00', label: 'Date' })).toBe('2099-01-01T09:00:00.000Z');
    expect(parseDate({ value: '2099-01-01T09:00:00+02:00', label: 'Date' })).toBe('2099-01-01T07:00:00.000Z');
  });

  test('create post refuses a past schedule date', async () => {
    const seen = stubPostiz({ routes: [] });
    await expect(createPost.run(actionContext({
      propsValue: { type: 'schedule', date: '2020-01-01T00:00:00Z', integration: CHANNEL.id, content: 'Hi' },
    }))).rejects.toThrow('must be in the future');
    expect(seen).toHaveLength(0);
  });

  test('change post status refuses draft on a published post', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [post({ id: 'p1', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' })] } }] });
    await expect(changePostStatus.run(actionContext({ propsValue: { post_id: 'p1', status: 'draft' } }))).rejects.toThrow('already published');
    expect(seen.some((request) => request.method === 'PUT')).toBe(false);
  });

  test.each(['draft', 'schedule'])('change post status reports an unknown id for %s', async (status) => {
    stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [] } }] });
    await expect(changePostStatus.run(actionContext({ propsValue: { post_id: 'nope', status } }))).rejects.toThrow('was not found');
  });

  test.each([0, -3, 2.5])('analytics refuses days %s', async (days) => {
    const seen = stubPostiz({ routes: [] });
    await expect(getPostAnalytics.run(actionContext({ propsValue: { postId: 'p1', days } }))).rejects.toThrow('whole number');
    await expect(getPlatformAnalytics.run(actionContext({ propsValue: { integration: 'chan-1', days } }))).rejects.toThrow('whole number');
    expect(seen).toHaveLength(0);
  });

  test('upload refuses an unsupported extension before calling Postiz', async () => {
    const seen = stubPostiz({ routes: [] });
    await expect(uploadFileFromUrl.run(actionContext({ propsValue: { url: 'https://example.com/file.pdf' } }))).rejects.toThrow('png, jpg, jpeg, gif, webp, mp4');
    expect(seen).toHaveLength(0);
  });

  test('upload accepts a png url', async () => {
    const seen = stubPostiz({ routes: [{ method: 'POST', path: '/upload-from-url', body: { id: 'm1', name: 'a.png', path: 'https://uploads.postiz.com/a.png' } }] });
    await uploadFileFromUrl.run(actionContext({ propsValue: { url: 'https://example.com/a.PNG?x=1' } }));
    expect(seen[0].body).toEqual({ url: 'https://example.com/a.PNG?x=1' });
  });

  test('upload passes a url with no extension through to Postiz', async () => {
    const seen = stubPostiz({ routes: [{ method: 'POST', path: '/upload-from-url', body: { id: 'm2', name: 'b.png', path: 'https://uploads.postiz.com/b.png' } }] });
    await uploadFileFromUrl.run(actionContext({ propsValue: { url: 'https://cdn.example.com/signed/abc123?sig=xyz' } }));
    expect(seen).toHaveLength(1);
  });

  test('list posts refuses start after end', async () => {
    const seen = stubPostiz({ routes: [] });
    await expect(listPosts.run(actionContext({
      propsValue: { startDate: '2026-12-01T00:00:00Z', endDate: '2026-11-01T00:00:00Z' },
    }))).rejects.toThrow('Start Date must be before End Date');
    expect(seen).toHaveLength(0);
  });
});

describe('media on posts', () => {
  const createRoutes: Route[] = [
    { method: 'GET', path: '/integrations', body: [CHANNEL] },
    { method: 'POST', path: '/posts', body: [{ postId: 'post-1', integration: CHANNEL.id }] },
  ];

  async function sentImages({ media, routes = [], content = 'Hi' }: { media: unknown[]; routes?: Route[]; content?: string }) {
    const seen = stubPostiz({ routes: [...routes, ...createRoutes] });
    await aiPublishPostNow.run(actionContext({ propsValue: { channel_id: CHANNEL.id, content, media } }));
    const value = firstPostItem({ request: seen.find((request) => request.method === 'POST') })['value'];
    return { value, lookups: seen.filter((request) => request.url.endsWith('/media')).length };
  }

  test('alt text of a media item is kept', async () => {
    const { value } = await sentImages({ media: [{ ...MEDIA, alt: 'A red bike' }] });
    expect(value).toMatchObject([{ image: [{ id: MEDIA.id, path: MEDIA.path, alt: 'A red bike' }] }]);
    vi.restoreAllMocks();
    const byId = await sentImages({ media: [{ id: MEDIA.id, alt: 'A red bike' }], routes: [{ method: 'GET', path: '/media', body: { pages: 1, results: [MEDIA] } }] });
    expect(byId.value).toMatchObject([{ image: [{ path: MEDIA.path, alt: 'A red bike' }] }]);
  });

  test('a whole media item is attached without a lookup', async () => {
    const { value, lookups } = await sentImages({ media: [MEDIA] });
    expect(value).toEqual([{ content: 'Hi', image: [{ id: MEDIA.id, path: MEDIA.path }] }]);
    expect(lookups).toBe(0);
  });

  test.each([{ media: [''] }, { media: [{ name: 'a.png' }] }, { media: [null] }])('unusable media %j fails instead of posting without it', async ({ media }) => {
    const seen = stubPostiz({ routes: createRoutes });
    await expect(aiPublishPostNow.run(actionContext({ propsValue: { channel_id: CHANNEL.id, content: 'Hi', media } }))).rejects.toThrow('Media item 1 is empty');
    expect(seen.some((request) => request.method === 'POST')).toBe(false);
  });

  test('media is found by ID past page 20', async () => {
    const pages: Route[] = Array.from({ length: 21 }, (_, index) => ({
      method: 'GET',
      path: '/media',
      page: String(index + 1),
      body: { pages: 21, results: [{ id: `m${index + 1}`, path: `https://uploads.postiz.com/${index + 1}.png` }] },
    }));
    const { value, lookups } = await sentImages({ media: ['m21'], routes: pages });
    expect(value).toMatchObject([{ image: [{ id: 'm21' }] }]);
    expect(lookups).toBe(21);
  });

  test('the ID and path of one file attach it once', async () => {
    const { value } = await sentImages({ media: [MEDIA.id, MEDIA.path], routes: [{ method: 'GET', path: '/media', body: { pages: 1, results: [MEDIA] } }] });
    expect(value).toHaveProperty('0.image.length', 1);
  });

  test('a post with media can have empty content, a post with neither is refused', async () => {
    expect((await sentImages({ media: [MEDIA], content: '' })).value).toMatchObject([{ content: '' }]);
    vi.restoreAllMocks();
    await expect(sentImages({ media: [], content: ' ' })).rejects.toThrow('Content is required');
  });
});

describe('create guards', () => {
  const routes: Route[] = [
    { method: 'GET', path: '/integrations', body: [CHANNEL] },
    { method: 'POST', path: '/posts', body: [{ postId: 'post-1', integration: CHANNEL.id }] },
  ];

  test.each(['', null])('a blank __type %j is filled in from the channel', async (type) => {
    const seen = stubPostiz({ routes });
    await aiPublishPostNow.run(actionContext({ propsValue: { channel_id: CHANNEL.id, content: 'Hi', settings: { __type: type } } }));
    expect(firstPostItem({ request: seen[1] })['settings']).toEqual({ __type: 'bluesky' });
  });

  test('create post refuses a draft whose date is empty or unreadable', async () => {
    const seen = stubPostiz({ routes });
    await expect(createPost.run(actionContext({ propsValue: { type: 'draft', integration: CHANNEL.id, content: 'Hi', date: undefined } }))).rejects.toThrow('A draft needs one');
    expect(seen).toHaveLength(0);
  });

  test('an answer without the created post fails', async () => {
    stubPostiz({ routes: [routes[0], { method: 'POST', path: '/posts', body: '<html></html>' }] });
    await expect(createPost.run(actionContext({ propsValue: { type: 'now', integration: CHANNEL.id, content: 'Hi' } }))).rejects.toThrow('did not return the created post');
  });

  test('a disabled channel is refused for publishing but not for drafts', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/integrations', body: [{ ...CHANNEL, disabled: true }] }, routes[1]] });
    const propsValue = { channel_id: CHANNEL.id, content: 'Hi' };
    await expect(aiPublishPostNow.run(actionContext({ propsValue }))).rejects.toThrow('is disabled in Postiz');
    await expect(aiPublishPostNow.run(actionContext({ propsValue: { ...propsValue, settings: { __type: 'bluesky' } } }))).rejects.toThrow('is disabled in Postiz');
    await expect(aiCreateDraftPost.run(actionContext({ propsValue }))).resolves.toMatchObject({ type: 'draft' });
  });

  test('a draft keeps the given publish date', async () => {
    const seen = stubPostiz({ routes });
    await aiCreateDraftPost.run(actionContext({ propsValue: { channel_id: CHANNEL.id, content: 'Hi', publish_date: '2099-01-01 09:00' } }));
    expect(bodyOf({ request: seen[1] })).toMatchObject({ type: 'draft', date: '2099-01-01T09:00:00.000Z' });
  });

  test.each(['2027-02-30T09:00:00Z', '12/05/2027', 'next week 2027', '2027-13-01'])('parseDate refuses %s', (value) => {
    expect(() => parseDate({ value, label: 'Date' })).toThrow('must be an ISO 8601 date');
  });

  test.each(['2027-01-31 09:00:00+00', '2027-01-31T11:00:00+02', '2027-01-31T11:00:00+0200'])('parseDate reads the offset of %s', (value) => {
    expect(parseDate({ value, label: 'Date' })).toBe('2027-01-31T09:00:00.000Z');
  });

  test('parseDate reads a space like a T', () => {
    expect(parseDate({ value: '2099-01-01 09:00:00', label: 'Date' })).toBe('2099-01-01T09:00:00.000Z');
  });
});

describe('answers that are not the API', () => {
  const html = '<html>sign in</html>';

  test('list channels, list posts and list media name the Base URL', async () => {
    stubPostiz({ routes: ['/integrations', '/posts', '/media'].map((path) => ({ method: 'GET', path, body: html })) });
    await expect(listIntegrations.run(actionContext({ propsValue: {} }))).rejects.toThrow('Base URL');
    await expect(listPosts.run(actionContext({ propsValue: { startDate: '2026-11-01', endDate: '2026-12-01' } }))).rejects.toThrow('Base URL');
    await expect(listMedia.run(actionContext({ propsValue: {} }))).rejects.toThrow('Base URL');
  });

  test('list posts refuses a range without length and says how to read one day', async () => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [] } }] });
    const day = '2026-12-01T00:00:00.000Z';
    await expect(listPosts.run(actionContext({ propsValue: { startDate: day, endDate: day } }))).rejects.toThrow('next day');
    expect(seen).toHaveLength(0);
  });

  test('upload, free slot and channel settings refuse a page that is not the API', async () => {
    stubPostiz({
      routes: [
        { method: 'POST', path: '/upload-from-url', body: html },
        { method: 'GET', path: '/find-slot/c1', body: html },
        { method: 'GET', path: '/integration-settings/c1', body: html },
      ],
    });
    await expect(uploadFileFromUrl.run(actionContext({ propsValue: { url: 'https://example.com/a.png' } }))).rejects.toThrow('Base URL');
    await expect(findAvailableSlot.run(actionContext({ propsValue: { integration: 'c1' } }))).rejects.toThrow('Base URL');
    await expect(getChannelSettings.run(actionContext({ propsValue: { channel_id: 'c1' } }))).rejects.toThrow('Base URL');
  });

  test('the channel dropdown marks disabled channels and shows why loading failed', async () => {
    const load = () => postizCommon.integrationDropdown.options({ auth: AUTH }, { ...createMockActionContext({ propsValue: {} }), input: {}, searchValue: undefined });
    stubPostiz({ routes: [{ method: 'GET', path: '/integrations', body: [{ ...CHANNEL, disabled: true }] }] });
    expect(await load()).toMatchObject({ options: [{ value: CHANNEL.id, label: expect.stringContaining('disabled') }] });
    vi.restoreAllMocks();
    stubPostiz({ routes: [{ method: 'GET', path: '/integrations', body: html }] });
    expect(await load()).toMatchObject({ disabled: true, placeholder: expect.stringContaining('Check that the Base URL') });
  });

  test('list posts sends the customer and returns the note', async () => {
    const listed = { ...post({ id: 'a', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' }), note: 'sent to inbox' };
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [listed] } }] });
    const result = await listPosts.run(actionContext({ propsValue: { startDate: '2026-11-01', endDate: '2026-12-01', customer: ' cust-1 ' } }));
    expect(seen[0].queryParams).toMatchObject({ customer: 'cust-1' });
    expect(result).toMatchObject([{ id: 'a', note: 'sent to inbox' }]);
  });

  test('validate refuses a page that is not the API', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', body: html }] });
    expect(await validate({ baseUrl: 'https://example.com' })).toMatchObject({ valid: false, error: expect.stringContaining('Base URL') });
  });

  test('validate shows a missing subscription', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/is-connected', status: 401, body: { msg: 'No subscription found' } }] });
    expect(await validate({ baseUrl: 'https://api.postiz.com/public/v1' })).toMatchObject({ valid: false, error: expect.stringContaining('No subscription found') });
  });

  test('post analytics without a platform link fails with the reason', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/analytics/post/p1', body: { missing: true } }] });
    await expect(getPostAnalytics.run(actionContext({ propsValue: { postId: 'p1', days: 7 } }))).rejects.toThrow('connect it to the published post');
  });

  test('analytics maps metrics', async () => {
    stubPostiz({ routes: [{ method: 'GET', path: '/analytics/chan-1', body: [{ label: 'Likes', ratio: true, notDaily: true, percentageChange: 5, data: [{ date: '2026-11-01', total: '3' }] }] }] });
    expect(await getPlatformAnalytics.run(actionContext({ propsValue: { integration: 'chan-1', days: 7 } }))).toEqual([
      { metric: 'Likes', total: null, ratio: true, percentage_change: 5, daily_data: '2026-11-01:3', not_daily: true },
    ]);
  });

  test('deleting a post that is not there says so, other errors are kept', async () => {
    stubPostiz({
      routes: [
        { method: 'DELETE', path: '/posts/gone', status: 404, body: { message: 'Post not found' } },
        { method: 'DELETE', path: '/posts/boom', status: 500, body: { message: 'db down' } },
        { method: 'DELETE', path: '/posts/page', body: '<html></html>' },
        { method: 'DELETE', path: '/posts/gone-old', status: 500, body: { message: "Cannot read properties of undefined (reading 'integrationId')" } },
      ],
    });
    await expect(deletePost.run(actionContext({ propsValue: { postId: 'gone' } }))).rejects.toThrow('nothing was deleted');
    await expect(deletePost.run(actionContext({ propsValue: { postId: 'gone-old' } }))).rejects.toThrow('nothing was deleted');
    await expect(deletePost.run(actionContext({ propsValue: { postId: 'boom' } }))).rejects.toThrow('db down');
    await expect(deletePost.run(actionContext({ propsValue: { postId: 'page' } }))).rejects.toThrow('did not confirm');
  });

  test('upload returns every documented field', async () => {
    const body = { id: 'm1', name: 'a.png', path: MEDIA.path, organizationId: 'org-1', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' };
    stubPostiz({ routes: [{ method: 'POST', path: '/upload-from-url', body }] });
    expect(await uploadFileFromUrl.run(actionContext({ propsValue: { url: 'https://example.com/a.png' } }))).toEqual({
      id: 'm1',
      name: 'a.png',
      path: MEDIA.path,
      organization_id: 'org-1',
      created_at: body.createdAt,
      updated_at: body.updatedAt,
    });
  });
});

describe('new published post keeps its place', () => {
  const first = post({ id: 'a', state: 'PUBLISHED', publishDate: '2026-11-18T10:00:00.000Z' });
  const second = post({ id: 'b', state: 'PUBLISHED', publishDate: '2026-11-19T10:00:00.000Z' });

  function minutesAgo(minutes: number) {
    return new Date(Date.now() - minutes * 60 * 1000).toISOString();
  }

  function serve({ posts }: { posts: unknown }) {
    vi.restoreAllMocks();
    return stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts } }] });
  }

  async function poll({ store, posts }: { store: Store; posts: unknown }) {
    serve({ posts });
    return newPost.run(triggerContext({ store }));
  }

  async function enable({ store, posts, isRepublish }: { store: Store; posts: unknown; isRepublish?: boolean }) {
    serve({ posts });
    await newPost.onEnable(triggerContext({ store, isRepublish }));
  }

  test('a repetition is sent when Postiz has published it, not when its date passes', async () => {
    const store = memoryStore();
    const week1 = { ...first, releaseId: 'rel-1', intervalInDays: 7 };
    const week2 = { ...week1, publishDate: minutesAgo(2) };
    await enable({ store, posts: [] });
    expect(await poll({ store, posts: [week1] })).toHaveLength(1);
    expect(await poll({ store, posts: [week1, week2] })).toEqual([]);
    const published = [week1, week2].map((item) => ({ ...item, releaseId: 'rel-2' }));
    expect(await poll({ store, posts: published })).toEqual([expect.objectContaining({ id: 'a', publish_date: week2.publishDate })]);
    expect(await poll({ store, posts: published })).toEqual([]);
  });

  test('a repetition without a release ID waits until Postiz had time to publish it', async () => {
    const store = memoryStore();
    const earlier = { ...first, releaseId: 'missing', intervalInDays: 30 };
    await enable({ store, posts: [earlier] });
    expect(await poll({ store, posts: [{ ...earlier, publishDate: minutesAgo(15) }] })).toEqual([]);
    expect(await poll({ store, posts: [earlier, { ...earlier, publishDate: minutesAgo(1) }] })).toEqual([]);
    expect(await poll({ store, posts: [earlier, { ...earlier, publishDate: minutesAgo(41) }] })).toHaveLength(1);
  });

  test('a repetition that is still publishing when the flow is turned on is sent afterwards', async () => {
    const store = memoryStore();
    const running = { ...first, releaseId: 'rel-1', intervalInDays: 7, publishDate: minutesAgo(1) };
    await enable({ store, posts: [first, running] });
    expect(await poll({ store, posts: [first, running] })).toEqual([]);
    expect(await poll({ store, posts: [first, { ...running, releaseId: 'rel-2' }] })).toHaveLength(1);
    expect(await poll({ store, posts: [first, { ...running, releaseId: 'rel-2', publishDate: minutesAgo(50) }] })).toEqual([]);
  });

  test('a post that leaves the list and comes back is not sent again', async () => {
    const store = memoryStore();
    const posts = [{ ...first, releaseId: 'rel-1' }, second];
    await enable({ store, posts });
    expect(await poll({ store, posts: [] })).toEqual([]);
    expect(await poll({ store, posts })).toEqual([]);
  });

  test('a new date alone does not send a published post again, a new publication does', async () => {
    const store = memoryStore();
    const moved = { ...first, releaseId: 'rel-1', publishDate: '2026-11-20T10:00:00.000Z' };
    await enable({ store, posts: [{ ...first, releaseId: 'rel-1' }] });
    expect(await poll({ store, posts: [moved] })).toEqual([]);
    expect(await poll({ store, posts: [{ ...moved, publishDate: '2026-11-22T10:00:00.000Z', releaseId: 'rel-2' }] })).toHaveLength(1);
  });

  test('a post that gets its platform ID later is not sent again', async () => {
    const store = memoryStore();
    await enable({ store, posts: [] });
    expect(await poll({ store, posts: [{ ...first, releaseId: 'missing' }] })).toHaveLength(1);
    expect(await poll({ store, posts: [{ ...first, releaseId: 'rel-1' }] })).toEqual([]);
    expect(await poll({ store, posts: [{ ...first, releaseId: 'rel-1' }] })).toEqual([]);
  });

  test('a release ID that Postiz rewrites after publishing does not send the post again', async () => {
    const store = memoryStore();
    await enable({ store, posts: [{ ...first, releaseId: 'publish-1' }] });
    expect(await poll({ store, posts: [{ ...first, releaseId: 'publish-1' }, { ...second, releaseId: 'publish-2' }] })).toHaveLength(1);
    expect(await poll({ store, posts: [{ ...first, releaseId: 'real-1' }, { ...second, releaseId: 'real-2' }] })).toEqual([]);
    expect(await poll({ store, posts: [{ ...first, releaseId: 'real-1' }, { ...second, releaseId: 'real-2' }] })).toEqual([]);
  });

  test('the stored list stays under the store limit of 512 KB', async () => {
    const store = memoryStore();
    const month = (offset: number) => Array.from({ length: 6000 }, (_, index) => ({
      ...post({ id: `post0000000000000${offset}${String(index).padStart(7, '0')}`, state: 'PUBLISHED', publishDate: new Date(Date.UTC(2026, 10, 1) + index * 1000).toISOString() }),
      releaseId: `7400000000${offset}${String(index).padStart(8, '0')}`,
    }));
    await enable({ store, posts: month(1) });
    await poll({ store, posts: month(2) });
    await poll({ store, posts: month(3) });
    expect(JSON.stringify([...store.data.values()]).length).toBeLessThan(512 * 1024);
  });

  test('an overdue post stuck in the queue is scheduled again', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/posts', body: { posts: [{ ...first, state: 'QUEUE', publishDate: minutesAgo(60) }, { ...first, state: 'QUEUE', publishDate: '2099-01-01T09:00:00.000Z' }] } },
        { method: 'PUT', path: '/posts/a/status', body: { id: 'a', state: 'QUEUE' } },
      ],
    });
    await changePostStatus.run(actionContext({ propsValue: { post_id: 'a', status: 'schedule' } }));
    expect(seen.filter((request) => request.method === 'PUT')).toHaveLength(1);
  });

  test.each(['2099-01-01T09:00:00.000Z', minutesAgo(30)])('scheduling a post that waits or is being published (%s) changes nothing', async (publishDate) => {
    const seen = stubPostiz({ routes: [{ method: 'GET', path: '/posts', body: { posts: [{ ...first, state: 'QUEUE', publishDate }] } }] });
    expect(await changePostStatus.run(actionContext({ propsValue: { post_id: 'a', status: 'schedule' } }))).toEqual({ id: 'a', state: 'QUEUE' });
    expect(seen).toHaveLength(1);
  });

  test('every repetition of a repeating post is sent once', async () => {
    const store = memoryStore();
    const nextWeek = { ...first, publishDate: '2026-11-25T10:00:00.000Z' };
    await enable({ store, posts: [] });
    expect(await poll({ store, posts: [first] })).toHaveLength(1);
    expect(await poll({ store, posts: [first, nextWeek] })).toEqual([expect.objectContaining({ id: 'a', publish_date: nextWeek.publishDate })]);
    expect(await poll({ store, posts: [first, nextWeek] })).toEqual([]);
  });

  test('the poll window ends now, so later repetitions are not sent early', async () => {
    const seen = serve({ posts: [] });
    await newPost.run(triggerContext({ store: memoryStore() }));
    expect(new Date(String(seen[0].queryParams?.['endDate'])).getTime()).toBeLessThanOrEqual(Date.now());
  });

  test('a republish keeps posts that are still waiting', async () => {
    const store = memoryStore();
    await enable({ store, posts: [first] });
    await newPost.onDisable(triggerContext({ store }));
    await enable({ store, posts: [first, second], isRepublish: true });
    expect(await poll({ store, posts: [first, second] })).toEqual([expect.objectContaining({ id: 'b' })]);
  });

  test('turning the flow off and on starts from now', async () => {
    const store = memoryStore();
    await enable({ store, posts: [first] });
    await enable({ store, posts: [first, second] });
    expect(await poll({ store, posts: [first, second] })).toEqual([]);
  });

  test('an upgrade from 0.1.x continues from its last poll', async () => {
    const store = memoryStore();
    await store.put('lastPoll', new Date(first.publishDate).getTime());
    await enable({ store, posts: [first, second], isRepublish: true });
    expect(await poll({ store, posts: [first, second] })).toEqual([expect.objectContaining({ id: 'b' })]);
  });

  test('an answer without posts fails and keeps the stored state', async () => {
    const store = memoryStore();
    await enable({ store, posts: [first] });
    await expect(poll({ store, posts: undefined })).rejects.toThrow('Base URL');
    expect(await poll({ store, posts: [first] })).toEqual([]);
  });

  test('more posts than the old 5000 cap are not sent again', async () => {
    const store = memoryStore();
    const posts = Array.from({ length: 5001 }, (_, index) => post({ id: `p${index}`, state: 'PUBLISHED', publishDate: new Date(Date.UTC(2026, 10, 1) + index * 1000).toISOString() }));
    await enable({ store, posts });
    expect(await poll({ store, posts })).toEqual([]);
  });

  test('a repeating post can be moved to draft but not scheduled', async () => {
    const seen = stubPostiz({
      routes: [
        { method: 'GET', path: '/posts', body: { posts: [first, { ...first, publishDate: second.publishDate }] } },
        { method: 'PUT', path: '/posts/a/status', body: { id: 'a', state: 'DRAFT' } },
      ],
    });
    expect(await changePostStatus.run(actionContext({ propsValue: { post_id: 'a', status: 'draft' } }))).toEqual({ id: 'a', state: 'DRAFT' });
    await expect(changePostStatus.run(actionContext({ propsValue: { post_id: 'a', status: 'schedule' } }))).rejects.toThrow('already published');
    expect(seen.filter((request) => request.method === 'PUT')).toHaveLength(1);
  });
});

type Route = {
  method: string;
  path: string;
  status?: number;
  body?: unknown;
  networkError?: boolean;
  page?: string;
};
