import { createTrigger, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import {
  fetchPosts,
  mapPost,
  PostizAuth,
  PostizPost,
  postOutputFields,
  PUBLISHING_MS,
} from '../common';

const NEW_POST_SAMPLE = {
  id: 'abc123',
  content: 'Hello world! Check out our latest update.',
  publish_date: '2024-12-15T10:00:00.000Z',
  release_url: 'https://x.com/user/status/123456',
  state: 'PUBLISHED',
  error: null,
  note: null,
  integration_id: 'int_123',
  integration_provider: 'x',
  integration_name: 'My X Account',
};

export const newPost = createTrigger({
  auth: postizAuth,
  name: 'new_post',
  classification: 'READ',
  displayName: 'New Published Post',
  description: 'Triggers when a post dated in the last 30 days is published in Postiz',
  aiMetadata: {
    description:
      'Fires when a post reaches the published state in Postiz, emitting the published post with its id, content, publish date, release URL, and the channel it went out on. Use to react to content going live (e.g. to log, notify, or fetch post analytics). Polls posts dated in the last 30 days and emits each published post once, even when publishing finished after an earlier poll. A repeating post is emitted once per repetition, with the same id and a new publish date and release URL.',
  },
  props: {},
  outputSchema: {
    fields: postOutputFields,
  },
  sampleData: NEW_POST_SAMPLE,
  type: TriggerStrategy.POLLING,
  async test(context) {
    const posts = await fetchPublishedPosts({ auth: context.auth, now: Date.now() });
    return posts.length === 0 ? [NEW_POST_SAMPLE] : posts.slice(-5).reverse().map((post) => mapPost({ post }));
  },
  async onEnable(context) {
    if (context.isRepublish && (await readSeenKeys({ store: context.store })) !== null) {
      return;
    }
    const now = Date.now();
    const posts = await fetchPublishedPosts({ auth: context.auth, now });
    const lastPoll = context.isRepublish ? await context.store.get<number>(PREVIOUS_VERSION_KEY) : null;
    const baseline = typeof lastPoll === 'number'
      ? posts.filter((post) => toEpoch({ date: post.publishDate }) <= lastPoll)
      : posts;
    await context.store.put(SEEN_KEYS_KEY, baseline.flatMap((post) => postKeys({ post, now })));
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const seenKeys = await readSeenKeys({ store: context.store });
    const now = Date.now();
    const posts = await fetchPublishedPosts({ auth: context.auth, now });
    const { newPosts, nextSeenKeys } = selectNewPosts({ posts, seenKeys: seenKeys ?? [], now });
    await context.store.put(SEEN_KEYS_KEY, nextSeenKeys);
    return seenKeys === null ? [] : newPosts.map((post) => mapPost({ post }));
  },
});

async function fetchPublishedPosts({
  auth,
  now,
}: {
  auth: PostizAuth;
  now: number;
}): Promise<PostizPost[]> {
  const posts = await fetchPosts({
    auth,
    startDate: new Date(now - LOOKBACK_MS).toISOString(),
    endDate: new Date(now).toISOString(),
  });
  const published = posts
    .filter((post) => post.state === 'PUBLISHED')
    .sort((a, b) => toEpoch({ date: a.publishDate }) - toEpoch({ date: b.publishDate }));
  const latestPerId = new Map<string, PostizPost>();
  for (const post of published) {
    if (!hasRelease({ post }) && mayStillBePublishing({ post, now })) {
      continue;
    }
    latestPerId.delete(post.id);
    latestPerId.set(post.id, post);
  }
  return [...latestPerId.values()].slice(-MAX_TRACKED_POSTS);
}

function selectNewPosts({
  posts,
  seenKeys,
  now,
}: {
  posts: PostizPost[];
  seenKeys: string[];
  now: number;
}): { newPosts: PostizPost[]; nextSeenKeys: string[] } {
  const seen = new Set(seenKeys);
  const currentKeys = posts.flatMap((post) => postKeys({ post, now }));
  return {
    newPosts: posts.filter((post) => postKeys({ post, now }).every((key) => !seen.has(key))),
    nextSeenKeys: [...new Set([...currentKeys.reverse(), ...seenKeys])].slice(0, MAX_SEEN_KEYS),
  };
}

function postKeys({ post, now }: { post: PostizPost; now: number }): string[] {
  const dateKey = `${post.id}@${toEpoch({ date: post.publishDate }).toString(36)}`;
  if (!hasRelease({ post })) {
    return [dateKey];
  }
  const releaseKey = `${post.id}#${post.releaseId?.slice(-12)}`;
  return mayStillBePublishing({ post, now }) ? [releaseKey] : [dateKey, releaseKey];
}

function mayStillBePublishing({ post, now }: { post: PostizPost; now: number }): boolean {
  return Boolean(post.intervalInDays) && toEpoch({ date: post.publishDate }) > now - PUBLISHING_MS;
}

function hasRelease({ post }: { post: PostizPost }): boolean {
  return Boolean(post.releaseId) && post.releaseId !== 'missing';
}

function toEpoch({ date }: { date: string | null | undefined }): number {
  const epoch = date ? new Date(date).getTime() : 0;
  return Number.isNaN(epoch) ? 0 : epoch;
}

async function readSeenKeys({ store }: { store: Store }): Promise<string[] | null> {
  const stored = await store.get<string[]>(SEEN_KEYS_KEY);
  return Array.isArray(stored) ? stored : null;
}

const LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TRACKED_POSTS = 5000;
const MAX_SEEN_KEYS = 10000;
const SEEN_KEYS_KEY = 'postiz_new_post_seen_ids';
const PREVIOUS_VERSION_KEY = 'lastPoll';
