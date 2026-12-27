import { HttpMethod } from '@activepieces/pieces-common';
import { OutputSchema, Property } from '@activepieces/pieces-framework';
import { listIntegrations, postizApiCall, PostizAuth, requireList, requireText, withUtcOffset } from './index';

function parseDate({ value, label }: { value: unknown; label: string }): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'number') {
    const fromEpoch = new Date(value);
    if (!Number.isNaN(fromEpoch.getTime())) {
      return fromEpoch.toISOString();
    }
  }
  if (typeof value === 'string') {
    const text = withUtcOffset({ value });
    const parsed = new Date(text);
    const match = ISO_DATE.exec(text);
    if (match && !Number.isNaN(parsed.getTime()) && dayExists({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) })) {
      return parsed.toISOString();
    }
  }
  throw new Error(`${label} must be an ISO 8601 date such as 2027-01-31T09:00:00Z, got "${String(value)}".`);
}

function dayExists({ year, month, day }: { year: number; month: number; day: number }): boolean {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day;
}

function parseMediaEntries({ value }: { value: unknown }): PostizMediaEntry[] {
  if (value === undefined || value === null) {
    return [];
  }
  const rows = Array.isArray(value) ? value : [value];
  return rows.flatMap((row, index) => (Array.isArray(row) ? row : [row]).map((item) => toMediaEntry({ item, position: index + 1 })));
}

function toMediaEntry({ item, position }: { item: unknown; position: number }): PostizMediaEntry {
  const id = readText({ value: item instanceof Object ? Reflect.get(item, 'id') : undefined });
  const path = readText({ value: item instanceof Object ? Reflect.get(item, 'path') : undefined });
  const alt = readText({ value: item instanceof Object ? Reflect.get(item, 'alt') : undefined });
  const extra = alt ? { alt } : {};
  if (id && path) {
    return { id, path, ...extra };
  }
  const reference = id || path || readText({ value: item });
  if (reference.length === 0) {
    throw new Error(`Media item ${position} is empty or has no media ID or path. Remove it, or use the output of Upload File from URL or List Media.`);
  }
  return { reference, ...extra };
}

function readText({ value }: { value: unknown }): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

async function resolveMedia({
  auth,
  entries,
}: {
  auth: PostizAuth;
  entries: PostizMediaEntry[];
}): Promise<PostizMediaRef[]> {
  const wanted = new Set(entries.flatMap((entry) => ('reference' in entry ? [entry.reference] : [])));
  const found = await findMedia({ auth, wanted });
  const missing = [...wanted].filter((reference) => !found.has(reference));
  if (missing.length > 0) {
    throw new Error(
      `Media not found among the newest ${MAX_MEDIA_PAGES * MEDIA_PAGE_SIZE} files of the Postiz media library: ${missing.join(', ')}. Use an ID or path from Upload File from URL or List Media; upload an external link first. For an older file, map the whole item from List Media.`,
    );
  }
  const refs = entries.flatMap((entry) => {
    if (!('reference' in entry)) {
      return [entry];
    }
    const { reference, ...extra } = entry;
    const ref = found.get(reference);
    return ref ? [{ ...ref, ...extra }] : [];
  });
  return refs.filter((ref, index) => refs.findIndex((other) => other.id === ref.id) === index);
}

async function findMedia({ auth, wanted }: { auth: PostizAuth; wanted: Set<string> }): Promise<Map<string, PostizMediaRef>> {
  const found = new Map<string, PostizMediaRef>();
  for (let page = 1; page <= MAX_MEDIA_PAGES && found.size < wanted.size; page++) {
    const response = await postizApiCall<{ pages?: number; results?: PostizMediaRef[] }>({
      auth,
      method: HttpMethod.GET,
      path: '/media',
      queryParams: { page: String(page) },
    });
    const results = requireList<PostizMediaRef>({ value: response.body?.results, label: 'media files' });
    for (const { id, path } of results) {
      for (const reference of [id, path]) {
        if (wanted.has(reference)) {
          found.set(reference, { id, path });
        }
      }
    }
    if (page >= (response.body?.pages ?? 1) || results.length === 0) {
      break;
    }
  }
  return found;
}

function parseSettings({ value }: { value: unknown }): Record<string, unknown> {
  if (value === undefined || value === null || value === '') {
    return {};
  }
  const parsed: unknown = typeof value === 'string' ? parseJson({ text: value }) : value;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Settings must be a JSON object.');
  }
  const settings: Record<string, unknown> = { ...parsed };
  const { __type: channelType, ...rest } = settings;
  return channelType === undefined || channelType === null || channelType === '' ? rest : settings;
}

function parseJson({ text }: { text: string }): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Settings must be valid JSON.');
  }
}

async function resolveProviderType({
  auth,
  integrationId,
  type,
}: {
  auth: PostizAuth;
  integrationId: string;
  type: PostizPostType;
}): Promise<string> {
  const integrations = await listIntegrations({ auth });
  const match = integrations.find((integration) => integration.id === integrationId);
  if (!match) {
    throw new Error(`Channel "${integrationId}" was not found. Use List Channels to get a valid channel ID.`);
  }
  if (match.disabled && type !== 'draft') {
    throw new Error(`Channel "${match.name}" is disabled in Postiz, so the post would not go out. Enable it in Postiz first.`);
  }
  return match.identifier;
}

function buildCreatePostBody({
  type,
  date,
  integrationId,
  providerType,
  content,
  media,
  shortLink,
  settings,
}: {
  type: PostizPostType;
  date: string;
  integrationId: string;
  providerType: string;
  content: string;
  media: PostizMediaRef[];
  shortLink: boolean;
  settings: Record<string, unknown>;
}): Record<string, unknown> {
  const finalSettings = settings['__type'] === undefined
    ? { ...settings, __type: providerType }
    : settings;
  return {
    type,
    date,
    shortLink,
    tags: [],
    posts: [
      {
        integration: { id: integrationId },
        value: [{ content, image: media }],
        settings: finalSettings,
      },
    ],
  };
}

async function createPostizPost({
  auth,
  type,
  date,
  integrationId,
  content,
  media,
  shortLink,
  settings,
}: {
  auth: PostizAuth;
  type: PostizPostType;
  date: string | undefined;
  integrationId: string;
  content: unknown;
  media: unknown;
  shortLink: boolean;
  settings: unknown;
}): Promise<PostizCreatedPost> {
  const text = readContent({ value: content });
  const parsedSettings = parseSettings({ value: settings });
  const mediaRefs = await resolveMedia({ auth, entries: parseMediaEntries({ value: media }) });
  if (text.trim().length === 0 && mediaRefs.length === 0) {
    throw new Error('Content is required when no media is attached.');
  }
  const providerType = await resolveProviderType({ auth, integrationId, type });
  const body = buildCreatePostBody({
    type,
    date: date ?? new Date().toISOString(),
    integrationId,
    providerType,
    content: text,
    media: mediaRefs,
    shortLink,
    settings: parsedSettings,
  });
  const response = await postizApiCall<PostizCreatedPost[]>({
    auth,
    method: HttpMethod.POST,
    path: '/posts',
    body,
  });
  const created = Array.isArray(response.body) ? response.body[0] : undefined;
  if (!created) {
    throw new Error('Postiz did not return the created post. Check in Postiz whether it exists before you run this step again.');
  }
  return created;
}

function readContent({ value }: { value: unknown }): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error('Content must be text.');
  }
  return String(value);
}

async function createAiPost({
  auth,
  type,
  date,
  propsValue,
}: {
  auth: PostizAuth;
  type: PostizPostType;
  date: string;
  propsValue: { channel_id?: unknown; content?: unknown; media?: unknown; settings?: unknown };
}): Promise<AiCreatedPost> {
  const integrationId = requireText({ value: propsValue.channel_id, label: 'Channel ID' });
  const created = await createPostizPost({
    auth,
    type,
    date,
    integrationId,
    content: propsValue.content,
    media: propsValue.media,
    shortLink: false,
    settings: propsValue.settings,
  });
  return {
    post_id: created.postId,
    integration_id: created.integration ?? integrationId,
    type,
    publish_date: date,
  };
}

function aiPostProps() {
  return {
    channel_id: Property.ShortText({
      displayName: 'Channel ID',
      description: 'ID of the connected channel, from List Channels.',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'Content',
      description: 'Text of the post. Leave out only when media is attached.',
      required: false,
    }),
    media: Property.Array({
      displayName: 'Media',
      description: 'Media IDs or paths from Upload File from URL or List Media.',
      required: false,
    }),
    settings: Property.Json({
      displayName: 'Settings',
      description: 'Channel settings, see Get Channel Settings. Some channels, such as X or YouTube, need them.',
      required: false,
    }),
  };
}

const aiCreatedPostOutputSchema: OutputSchema = {
  fields: [
    { key: 'post_id', label: 'Post ID' },
    { key: 'integration_id', label: 'Channel ID' },
    { key: 'type', label: 'Post Type' },
    { key: 'publish_date', label: 'Publish Date', format: 'datetime' },
  ],
};

const MAX_MEDIA_PAGES = 100;
const MEDIA_PAGE_SIZE = 18;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/i;

export { parseDate, createPostizPost, createAiPost, aiPostProps, aiCreatedPostOutputSchema };

export type PostizPostType = 'now' | 'schedule' | 'draft';

export type PostizMediaRef = { id: string; path: string; alt?: string };

type PostizMediaEntry = PostizMediaRef | { reference: string; alt?: string };

export type PostizCreatedPost = { postId: string; integration: string };

export type AiCreatedPost = {
  post_id: string;
  integration_id: string;
  type: PostizPostType;
  publish_date: string;
};
