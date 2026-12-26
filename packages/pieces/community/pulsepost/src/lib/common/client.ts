import {
  httpClient,
  HttpMessageBody,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

async function request<T extends HttpMessageBody>({
  connection,
  method,
  path,
  body,
  queryParams,
}: RequestParams): Promise<T> {
  const target = resolveTarget(connection);
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${target.apiBase}${path}`,
    headers: {
      Authorization: target.v2 ? `Bearer ${target.apiKey}` : target.apiKey,
      Accept: 'application/json',
    },
    queryParams,
    body,
  });
  return response.body;
}

function resolveTarget(connection: PulsepostConnection): PulsepostTarget {
  const apiKey = connection.apiKey.trim();
  const v2 = apiKey.startsWith(V2_KEY_PREFIX);
  const root = normalizeRoot({ baseUrl: connection.baseUrl, v2 });
  assertPulsepostHost(root);
  return {
    apiKey,
    v2,
    apiBase: `${root}${v2 ? '/api/v1' : '/api/public/v1'}`,
  };
}

function normalizeRoot({
  baseUrl,
  v2,
}: {
  baseUrl: string | undefined;
  v2: boolean;
}): string {
  const custom = (baseUrl ?? '').trim();
  const useDefault =
    custom === '' || (v2 && custom.replace(/\/+$/, '') === DEFAULT_ROOT);
  const root = useDefault ? (v2 ? DEFAULT_ROOT_V2 : DEFAULT_ROOT) : custom;
  return root
    .replace(/\/+$/, '')
    .replace(/\/api\/public\/v1$/i, '')
    .replace(/\/api\/v1$/i, '')
    .replace(/\/+$/, '');
}

function assertPulsepostHost(root: string): void {
  const parsed = URL.canParse(root) ? new URL(root) : null;
  const host = parsed ? parsed.hostname.toLowerCase() : '';
  const allowed = host === 'nindzia.com' || host.endsWith('.nindzia.com');
  if (!parsed || parsed.protocol !== 'https:' || !allowed) {
    throw new Error(
      'Base URL must be an https://nindzia.com address, for example https://nindzia.com.',
    );
  }
}

async function listChannels(
  connection: PulsepostConnection,
): Promise<PulsepostChannel[]> {
  const target = resolveTarget(connection);
  if (target.v2) {
    const res = await request<{ channels?: V2Channel[] }>({
      connection,
      method: HttpMethod.GET,
      path: '/channels',
    });
    return (res.channels ?? []).map((c) => ({
      id: c.id,
      name: c.name ?? c.username ?? c.provider,
      provider: c.provider,
      disabled: c.status !== 'ACTIVE',
      picture: c.avatarUrl ?? null,
      profile: c.profileUrl ?? null,
    }));
  }
  const res = await request<V1Channel[]>({
    connection,
    method: HttpMethod.GET,
    path: '/integrations',
  });
  return (Array.isArray(res) ? res : []).map((c) => ({
    id: c.id,
    name: c.name ?? c.identifier,
    provider: c.identifier,
    disabled: Boolean(c.disabled),
    picture: c.picture ?? null,
    profile: c.profile ?? null,
  }));
}

async function listPosts({
  connection,
  startDate,
  endDate,
}: {
  connection: PulsepostConnection;
  startDate: string;
  endDate: string;
}): Promise<PulsepostPost[]> {
  const target = resolveTarget(connection);
  const queryParams: QueryParams = target.v2
    ? { from: startDate, to: endDate }
    : { startDate, endDate };
  const res = await request<{ posts?: RawPost[] }>({
    connection,
    method: HttpMethod.GET,
    path: '/posts',
    queryParams,
  });
  return (res.posts ?? []).map(flattenPost);
}

async function uploadFromUrl({
  connection,
  url,
}: {
  connection: PulsepostConnection;
  url: string;
}): Promise<{ id: string; path: string }> {
  const target = resolveTarget(connection);
  if (target.v2) {
    const media = await request<{ id: string; url: string }>({
      connection,
      method: HttpMethod.POST,
      path: '/media',
      body: { url },
    });
    return { id: media.id, path: media.url };
  }
  return request<{ id: string; path: string }>({
    connection,
    method: HttpMethod.POST,
    path: '/upload-from-url',
    body: { url },
  });
}

async function createPost({
  connection,
  post,
}: {
  connection: PulsepostConnection;
  post: NewPost;
}): Promise<Record<string, unknown>[]> {
  const target = resolveTarget(connection);
  const channels = await listChannels(connection);
  const missing = post.channelIds.filter(
    (id) => !channels.some((c) => c.id === id),
  );
  if (missing.length > 0) {
    throw new Error(
      `Channel not found in this PulsePost workspace: ${missing.join(', ')}`,
    );
  }
  const media = [];
  for (const url of post.mediaUrls) {
    media.push(await uploadFromUrl({ connection, url }));
  }
  if (target.v2) {
    const overrides = Object.keys(post.settings).length
      ? Object.fromEntries(
          post.channelIds.map((id) => [id, { settings: post.settings }]),
        )
      : {};
    const res = await request<Record<string, unknown>>({
      connection,
      method: HttpMethod.POST,
      path: '/posts',
      body: {
        body: post.content,
        mediaIds: media.map((m) => m.id),
        thread: post.comments.map((text) => ({ text, mediaIds: [] })),
        channelIds: post.channelIds,
        overrides,
        scheduledAt: post.date,
        mode: post.type,
      },
    });
    return [res];
  }
  const value = [
    {
      content: post.content,
      image: media.map((m) => ({ id: m.id, path: m.path })),
    },
    ...post.comments.map((content) => ({ content, image: [] })),
  ];
  const res = await request<
    Record<string, unknown>[] | Record<string, unknown>
  >({
    connection,
    method: HttpMethod.POST,
    path: '/posts',
    body: {
      type: post.type,
      shortLink: post.shortLink,
      date: post.date,
      tags: post.tags.map((t) => ({ value: t, label: t })),
      posts: post.channelIds.map((id) => ({
        integration: { id },
        value,
        settings: {
          ...post.settings,
          __type: channels.find((c) => c.id === id)?.provider,
        },
      })),
    },
  });
  return Array.isArray(res) ? res : [res];
}

async function deletePost({
  connection,
  postId,
  byGroup,
}: {
  connection: PulsepostConnection;
  postId: string;
  byGroup: boolean;
}): Promise<unknown> {
  const target = resolveTarget(connection);
  const id = encodeURIComponent(postId);
  const path = !target.v2 && byGroup ? `/posts/group/${id}` : `/posts/${id}`;
  return request<HttpMessageBody>({
    connection,
    method: HttpMethod.DELETE,
    path,
  });
}

function flattenPost(raw: RawPost): PulsepostPost {
  const state = String(raw.state ?? raw.status ?? '');
  return {
    id: raw.id,
    content: raw.content ?? raw.body ?? '',
    publish_date: raw.publishDate ?? raw.scheduledAt ?? null,
    state: STATE_ALIASES[state] ?? state,
    release_url: raw.releaseURL ?? null,
    group: raw.group ?? null,
    channel_id: raw.integration?.id ?? raw.channelId ?? null,
    channel_name: raw.integration?.name ?? null,
    channel_provider:
      raw.integration?.providerIdentifier ?? raw.integration?.provider ?? null,
  };
}

const DEFAULT_ROOT = 'https://nindzia.com';
const DEFAULT_ROOT_V2 = 'https://v2.nindzia.com';
const V2_KEY_PREFIX = 'pp_';
const STATE_ALIASES: Record<string, string> = {
  SCHEDULED: 'QUEUE',
  FAILED: 'ERROR',
  PARTIAL: 'ERROR',
};

export const pulsepostApi = {
  listChannels,
  listPosts,
  createPost,
  deletePost,
  resolveTarget,
};

export type PulsepostConnection = {
  apiKey: string;
  baseUrl: string | undefined;
};

export type PulsepostChannel = {
  id: string;
  name: string;
  provider: string;
  disabled: boolean;
  picture: string | null;
  profile: string | null;
};

export type PulsepostPost = {
  id: string;
  content: string;
  publish_date: string | null;
  state: string;
  release_url: string | null;
  group: string | null;
  channel_id: string | null;
  channel_name: string | null;
  channel_provider: string | null;
};

export type NewPost = {
  channelIds: string[];
  content: string;
  type: 'draft' | 'schedule' | 'now';
  date: string;
  mediaUrls: string[];
  comments: string[];
  settings: Record<string, unknown>;
  tags: string[];
  shortLink: boolean;
};

type RequestParams = {
  connection: PulsepostConnection;
  method: HttpMethod;
  path: string;
  body?: unknown;
  queryParams?: QueryParams;
};

type PulsepostTarget = {
  apiKey: string;
  v2: boolean;
  apiBase: string;
};

type V1Channel = {
  id: string;
  name?: string;
  identifier: string;
  disabled?: boolean;
  picture?: string;
  profile?: string;
};

type V2Channel = {
  id: string;
  name?: string;
  username?: string;
  provider: string;
  status?: string;
  avatarUrl?: string;
  profileUrl?: string;
};

type RawPost = {
  id: string;
  content?: string;
  body?: string;
  publishDate?: string;
  scheduledAt?: string;
  state?: string;
  status?: string;
  releaseURL?: string;
  group?: string;
  channelId?: string;
  integration?: {
    id?: string;
    name?: string;
    providerIdentifier?: string;
    provider?: string;
  };
};
