import { createHmac } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { robinreach } from '../src';
import { addIdeaAction } from '../src/lib/actions/add-idea';
import { createPostAction } from '../src/lib/actions/create-post';
import { findPostsAction } from '../src/lib/actions/find-posts';
import { reschedulePostAction } from '../src/lib/actions/reschedule-post';
import { updatePostAction } from '../src/lib/actions/update-post';
import { uploadMediaAction } from '../src/lib/actions/upload-media';
import { robinreachTriggers } from '../src/lib/triggers/events';
import { API_KEY, call, makeContext, makeStore, stubApi } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CREATED = { status: 201, body: { status: true, post_id: 123, post_status: 'draft', message: 'Post created successfully' } };

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(robinreach.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'add_idea',
      'create_post',
      'delete_post',
      'find_posts',
      'get_post',
      'publish_post_now',
      'reply_to_comment',
      'reschedule_post',
      'update_post',
      'upload_media',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
    }
    expect(actions.filter((action) => action.classification === 'DESTRUCTIVE').map((action) => action.name)).toEqual(['delete_post']);
    const triggers = Object.values(robinreach.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      'comment_received',
      'message_received',
      'post_approved',
      'post_failed',
      'post_partially_published',
      'post_published',
      'post_rejected',
      'review_received',
    ]);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.sampleData, trigger.name).toMatchObject({ event_id: expect.any(String), brand_name: 'Acme Inc' });
    }
  });
});

describe('create_post', () => {
  it('saves a draft with the key in the header, numeric profile IDs and a publish time of now', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T10:00:00.000Z') });
    const calls = stubApi({ 'POST /posts': CREATED });
    const result = await call({
      fn: createPostAction.run,
      ctx: makeContext({
        props: { brandId: 'acme', profileIds: ['101', 'abc'], content: 'Hello', mode: 'draft', mediaUrls: ['https://cdn.example.com/a.png', ' '], labels: ['Launch'] },
      }),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(calls[0].query).toEqual({ brand_id: 'acme' });
    expect(calls[0].body).toEqual({
      content: 'Hello',
      social_profile_ids: [101, 'abc'],
      status: 'draft',
      publish_time: '2026-12-08T10:00:00.000Z',
      media_urls: ['https://cdn.example.com/a.png'],
      labels: ['Launch'],
    });
    expect(result).toEqual({ post_id: 123, post_status: 'draft', message: 'Post created successfully', idea_warning: null, published_now: false });
  });

  it('schedules with the given time, timezone, platform options and idea', async () => {
    const calls = stubApi({ 'POST /posts': { status: 201, body: { ...CREATED.body, post_status: 'scheduled' } } });
    await call({
      fn: createPostAction.run,
      ctx: makeContext({
        props: {
          profileIds: ['101'],
          content: 'Hello',
          mode: 'scheduled',
          publishTime: '2027-01-02T03:04:05Z',
          timezone: 'America/Los_Angeles',
          platformOptions: { youtube: { title: 'Demo' } },
          ideaId: 57,
        },
      }),
    });
    expect(calls[0].query).toEqual({});
    expect(calls[0].body).toMatchObject({
      status: 'scheduled',
      publish_time: '2027-01-02T03:04:05Z',
      timezone: 'America/Los_Angeles',
      platform_options: { youtube: { title: 'Demo' } },
      idea_id: 57,
    });
  });

  it.each([
    [{ profileIds: ['101'], content: 'Hello', mode: 'scheduled' }, 'Publish Time is required'],
    [{ profileIds: ['101'], content: 'Hello', mode: 'pending_approval' }, 'Publish Time is required'],
    [{ profileIds: [], content: 'Hello', mode: 'draft' }, 'Choose at least one social profile'],
  ])('refuses %j before calling RobinReach', async (props, message) => {
    const calls = stubApi({});
    await expect(call({ fn: createPostAction.run, ctx: makeContext({ props }) })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });

  it('publishes now by saving a draft and then publishing it', async () => {
    const calls = stubApi({
      'POST /posts': CREATED,
      'POST /posts/123/publish_now': { success: true, message: 'Post #123 is being published now across facebook.' },
    });
    const result = await call({
      fn: createPostAction.run,
      ctx: makeContext({ props: { brandId: 'acme', profileIds: ['101'], content: 'Hello', mode: 'now' } }),
    });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['POST /posts', 'POST /posts/123/publish_now']);
    expect(calls[0].body).toMatchObject({ status: 'draft' });
    expect(calls[1].query).toEqual({ brand_id: 'acme' });
    expect(result).toMatchObject({ post_id: 123, post_status: 'publishing', published_now: true, message: 'Post #123 is being published now across facebook.' });
  });

  it('says the draft was kept when publishing fails', async () => {
    stubApi({ 'POST /posts': CREATED, 'POST /posts/123/publish_now': { status: 422, body: { error: 'Instagram posts must include an image or video' } } });
    await expect(
      call({ fn: createPostAction.run, ctx: makeContext({ props: { profileIds: ['101'], content: 'Hello', mode: 'now' } }) })
    ).rejects.toThrow('The post was saved as draft 123 but not published. RobinReach refused the request: Instagram posts must include an image or video');
  });
});

describe('errors from RobinReach', () => {
  it.each([
    [{ status: 401, body: { error: 'Unauthorized' } }, 'RobinReach did not accept the API key'],
    [{ status: 422, body: { status: false, errors: ['Twitter allows up to 280 characters only', 'YouTube needs a title'] } }, 'RobinReach refused the request: Twitter allows up to 280 characters only YouTube needs a title'],
    [{ status: 429, body: { error: 'Rate limit exceeded.', retry_after_seconds: 42 } }, 'RobinReach rate limit reached. Try again in 42 seconds.'],
    [{ status: 404, body: {} }, 'RobinReach could not find that'],
    [{ status: 422, body: { success: false, failed: [{ index: 1, errors: ['Title is too long'] }], message: 'No ideas were added. See failed.' } }, 'RobinReach refused the request: Title is too long'],
    [{ status: 403, body: { error: 'Plan limit reached', message: 'ignored' } }, 'RobinReach refused the request: Plan limit reached'],
    [{ status: 500, body: 'oops' }, 'RobinReach answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /posts': reply });
    const failure = call({ fn: createPostAction.run, ctx: makeContext({ props: { profileIds: ['101'], content: 'Hello', mode: 'draft' } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe('other actions', () => {
  it('upload_media sends the file as a form with its name, folder and tags', async () => {
    const calls = stubApi({
      'POST /attachments': { status: 201, body: { id: 345, name: 'Banner', file_name: 'banner.png', url: 'https://cdn.example.com/banner.png', media_type: 'image', tags: ['spring', 'banner'] } },
    });
    const result = await call({
      fn: uploadMediaAction.run,
      ctx: makeContext({
        props: { brandId: 'acme', file: { filename: 'banner.png', data: Buffer.from('12345') }, name: 'Banner', folderName: 'Campaigns', tags: ['spring', 'banner'] },
      }),
    });
    expect(calls[0].query).toEqual({ brand_id: 'acme' });
    expect(calls[0].headers['content-type']).toBeUndefined();
    expect(calls[0].body).toEqual([
      ['file', { name: 'banner.png', size: 5 }],
      ['name', 'Banner'],
      ['folder_name', 'Campaigns'],
      ['tags', 'spring,banner'],
    ]);
    expect(result).toMatchObject({ id: 345, url: 'https://cdn.example.com/banner.png', tags: 'spring, banner' });
  });

  it('update_post sends only what changed, and refuses an empty change', async () => {
    const calls = stubApi({ 'PATCH /posts/123': { success: true, post_id: 123 } });
    await call({
      fn: updatePostAction.run,
      ctx: makeContext({ props: { postId: '123', content: ' New text ', labels: ['Evergreen'], replaceLabels: true, mediaUrls: [] } }),
    });
    expect(calls[0].body).toEqual({ content: 'New text', labels: ['Evergreen'], replace_labels: true });
    await expect(call({ fn: updatePostAction.run, ctx: makeContext({ props: { postId: '123' } }) })).rejects.toThrow('Nothing to change');
    expect(calls).toHaveLength(1);
  });

  it('reschedule_post sends the new time', async () => {
    const calls = stubApi({ 'POST /posts/123/reschedule': { success: true, post_id: 123 } });
    await call({ fn: reschedulePostAction.run, ctx: makeContext({ props: { postId: 123, publishTime: '2027-01-02T03:04:05Z' } }) });
    expect(calls[0].body).toEqual({ publish_time: '2027-01-02T03:04:05Z' });
  });

  it('find_posts filters by status and page and puts the page numbers beside the posts', async () => {
    const calls = stubApi({
      'GET /posts': { posts: [{ id: 1, content: 'A' }], pagination: { current_page: 2, next_page: 3, prev_page: 1, total_pages: 5, total_count: 50 } },
    });
    const result = await call({ fn: findPostsAction.run, ctx: makeContext({ props: { brandId: 'acme', status: 'failed', page: 2 } }) });
    expect(calls[0].query).toEqual({ brand_id: 'acme', status: 'failed', page: '2' });
    expect(result).toEqual({ posts: [{ id: 1, content: 'A' }], current_page: 2, next_page: 3, total_pages: 5, total_count: 50 });
  });

  it('add_idea sends the idea as a list of one, the only form RobinReach accepts', async () => {
    const idea = { id: 57, title: 'Behind the scenes', notes: null, column: 'ideas', links: ['https://example.com'], labels: ['bts', 'launch'], created_at: '2026-12-08T10:00:00Z' };
    const calls = stubApi({ 'POST /ideas': { success: true, created: [{ ...idea, format: 'reel' }] } });
    const result = await call({
      fn: addIdeaAction.run,
      ctx: makeContext({ props: { title: 'Behind the scenes', links: ['https://example.com'], labels: ['bts', 'launch'], format: 'reel' } }),
    });
    expect(calls[0].body).toEqual({ ideas: [{ title: 'Behind the scenes', links: ['https://example.com'], labels: ['bts', 'launch'], format: 'reel' }] });
    expect(result).toEqual({ id: 57, title: 'Behind the scenes', notes: null, column: 'ideas', format: 'reel', links: 'https://example.com', labels: 'bts, launch', created_at: '2026-12-08T10:00:00Z' });
  });
});

describe('triggers', () => {
  const SECRET = 'whsec_test';
  const trigger = robinreachTriggers.find((item) => item.name === 'comment_received');
  const event = {
    id: 'evt_1',
    type: 'comment.received',
    created_at: '2026-11-02T19:44:29Z',
    api_version: '2026-11-01',
    data: {
      brand: { id: 'b1', name: 'Acme Inc' },
      thread: { id: 91, platform: 'facebook' },
      comment: { id: 502, content: 'Love this!' },
      author: { name: 'Jane Doe' },
      reply_with: { thread_id: 91, reply_to_comment_id: 'fb:1' },
    },
  };

  function delivery({ body = event, secret = SECRET }: { body?: Record<string, unknown>; secret?: string }) {
    const rawBody = JSON.stringify(body);
    const signature = createHmac('sha256', secret).update(`1762112669.${rawBody}`).digest('hex');
    return { body, rawBody, headers: { 'x-robinreach-signature': `t=1762112669,v1=${signature}` }, queryParams: {} };
  }

  async function enabled() {
    const calls = stubApi({
      'POST /webhook_endpoints': { status: 201, body: { id: 8, secret: SECRET, events: ['comment.received'] } },
      'DELETE /webhook_endpoints/8': { success: true, id: 8 },
    });
    const store = makeStore();
    await call({ fn: trigger?.onEnable, ctx: makeContext({ props: { brandId: 'acme' }, extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    return { calls, store };
  }

  function run({ store, payload }: { store: ReturnType<typeof makeStore>; payload: unknown }) {
    return call({ fn: trigger?.run, ctx: makeContext({ extra: { store, payload } }) });
  }

  it('registers a webhook for its one event on the chosen brand and keeps the secret', async () => {
    const { calls, store } = await enabled();
    expect(calls[0].query).toEqual({ brand_id: 'acme' });
    expect(calls[0].body).toEqual({ url: 'https://flows.example.com/hook/1', events: ['comment.received'], description: 'Activepieces: New Comment' });
    expect(store.data.get('robinreach_webhook')).toEqual({ id: '8', secret: SECRET });
  });

  it('watches every brand when none is chosen, and falls back for a key of one brand', async () => {
    const calls = stubApi({ 'POST /webhook_endpoints': { status: 201, body: { id: 8, secret: SECRET } } });
    await call({ fn: trigger?.onEnable, ctx: makeContext({ extra: { webhookUrl: 'https://flows.example.com/hook/1' } }) });
    expect(calls[0].query).toEqual({});
    expect(calls[0].body).toMatchObject({ events: ['comment.received'], all_brands: true });

    const store = makeStore();
    const replies = [{ status: 403, body: { error: 'all_brands can only be set with the master API key.' } }, { status: 201, body: { id: 9, secret: SECRET } }];
    const retried: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_: string, init?: RequestInit) => {
        retried.push(JSON.parse(String(init?.body)));
        const reply = replies[retried.length - 1];
        return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
      })
    );
    await call({ fn: trigger?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    expect(retried).toHaveLength(2);
    expect(retried[1]).not.toHaveProperty('all_brands');
    expect(store.data.get('robinreach_webhook')).toEqual({ id: '9', secret: SECRET });
  });

  it('returns a signed event once, as flat fields', async () => {
    const { store } = await enabled();
    expect(await run({ store, payload: delivery({}) })).toEqual([
      {
        event_id: 'evt_1',
        event_type: 'comment.received',
        created_at: '2026-11-02T19:44:29Z',
        brand_id: 'b1',
        brand_name: 'Acme Inc',
        thread_id: 91,
        thread_platform: 'facebook',
        comment_id: 502,
        comment_content: 'Love this!',
        author_name: 'Jane Doe',
        reply_with_thread_id: 91,
        reply_with_reply_to_comment_id: 'fb:1',
      },
    ]);
    expect(await run({ store, payload: delivery({}) })).toEqual([]);
  });

  it.each([
    ['a wrong secret', delivery({ secret: 'whsec_other' })],
    ['a changed body', { ...delivery({}), rawBody: JSON.stringify({ ...event, id: 'evt_2' }) }],
    ['no signature', { ...delivery({}), headers: {} }],
    ['another event type', delivery({ body: { ...event, type: 'post.failed' } })],
  ])('ignores a delivery with %s', async (_, payload) => {
    const { store } = await enabled();
    expect(await run({ store, payload })).toEqual([]);
  });

  it('removes the webhook when disabled, also when RobinReach no longer has it', async () => {
    const { calls, store } = await enabled();
    await call({ fn: trigger?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/webhook_endpoints/8' });
    expect(store.data.size).toBe(0);

    store.data.set('robinreach_webhook', { id: '9', secret: SECRET });
    stubApi({ 'DELETE /webhook_endpoints/9': { status: 404, body: {} } });
    await call({ fn: trigger?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(store.data.size).toBe(0);
  });
});
