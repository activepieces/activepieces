import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';

export const POSTWITH_API = 'https://api.postwith.app/v1';

export type Json = Record<string, unknown>;

export function record(value: unknown): Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
}

/** Postwith answers { data, summary }; this is the data, with the plain-English summary kept beside it. */
export function answer(value: unknown): Json {
  const body = record(value);
  const data = record(body['data']);
  return typeof body['summary'] === 'string'
    ? { ...data, summary: body['summary'] }
    : data;
}

/** The plain words in a Postwith error answer, or a short fallback when there were none. */
export function errorMessage(error: unknown): string {
  let body: unknown = error instanceof HttpError ? error.response.body : undefined;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = undefined;
    }
  }
  const message = record(record(body)['error'])['message'];
  if (typeof message === 'string' && message !== '') return message;
  if (error instanceof HttpError) {
    if (error.response.status === 401) {
      return 'Postwith did not accept this API key. Make a new one in Postwith under Settings > Developers.';
    }
    return `Postwith answered with status ${error.response.status}.`;
  }
  return error instanceof Error ? error.message : 'Postwith did not answer as expected.';
}

/** Sends one request to Postwith's public API with the person's API key and gives back the parsed JSON answer. */
export async function postwithRequest({
  apiKey,
  method,
  path,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Json;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest<unknown>({
      method,
      url: `${POSTWITH_API}${path}`,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body } : {}),
    });
    return response.body;
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export type PostwithAccount = {
  id: string;
  network: string;
  name: string;
  canPost: boolean;
  note?: string;
};

/** Every account the API key reaches. */
export async function listAccounts(apiKey: string): Promise<PostwithAccount[]> {
  const accounts = record(
    record(await postwithRequest({ apiKey, method: HttpMethod.GET, path: '/accounts' }))['data']
  )['accounts'];
  if (!Array.isArray(accounts)) return [];
  return accounts.map(record).flatMap((account) =>
    typeof account['id'] === 'string'
      ? [
          {
            id: account['id'],
            network: String(account['network'] ?? 'Account'),
            name: String(account['name'] ?? account['id']),
            canPost: account['canPost'] !== false,
            ...(typeof account['note'] === 'string' ? { note: account['note'] } : {}),
          },
        ]
      : []
  );
}

/** One Pinterest account's boards. */
export async function listBoards(
  apiKey: string,
  accountId: string
): Promise<Array<{ boardId: string; name: string }>> {
  const boards = record(
    record(
      await postwithRequest({
        apiKey,
        method: HttpMethod.GET,
        path: `/accounts/${encodeURIComponent(accountId)}/boards`,
      })
    )['data']
  )['boards'];
  if (!Array.isArray(boards)) return [];
  return boards.map(record).flatMap((board) =>
    typeof board['boardId'] === 'string'
      ? [{ boardId: board['boardId'], name: String(board['name'] ?? board['boardId']) }]
      : []
  );
}

/** Adds one photo or video from a public https link to the person's media in Postwith. */
export async function addMediaFromLink(apiKey: string, url: string): Promise<Json> {
  const link = url.trim();
  if (!/^https:\/\//i.test(link)) {
    throw new Error(`Postwith takes media from public https links. "${url}" isn't one.`);
  }
  return answer(
    await postwithRequest({ apiKey, method: HttpMethod.POST, path: '/media', body: { url: link } })
  );
}

/** The offset of an IANA time zone at a given moment, like +02:00 or -05:00. */
export function zoneOffset(timeZone: string, at: Date): string {
  let part: string | undefined;
  try {
    part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((item) => item.type === 'timeZoneName')?.value;
  } catch {
    throw new Error(`"${timeZone}" isn't a time zone Postwith knows. Use one like America/New_York.`);
  }
  const match = part?.match(/GMT([+-]\d{2}):?(\d{2})?/);
  if (!match) return '+00:00';
  return `${match[1]}:${match[2] ?? '00'}`;
}

function offsetMinutes(offset: string): number {
  const match = offset.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/**
 * When the post goes out, as Postwith takes it: "now", or a date-time with its offset. A time without an offset is
 * read in the given time zone, with the offset that applies on that day (daylight saving included).
 */
export function goesOut(mode: unknown, dateTime: unknown, timeZone: string): string {
  if (mode !== 'later') return 'now';
  if (typeof dateTime !== 'string' || dateTime.trim() === '') {
    throw new Error('Choose a date and time for the post, or set When to Now.');
  }
  const value = dateTime.trim();
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return value;
  const local = value.length === 16 ? `${value}:00` : value.slice(0, 19);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)) {
    throw new Error(
      `"${value}" isn't a date and time Postwith can read. Use the date picker, or a value like 2026-12-05T09:00.`
    );
  }
  const guess = new Date(`${local}Z`);
  const first = zoneOffset(timeZone, guess);
  const corrected = new Date(guess.getTime() - offsetMinutes(first) * 60_000);
  return `${local}${zoneOffset(timeZone, corrected)}`;
}

/** Links or IDs from an Array property, or typed one per line or separated by commas. */
export function parseList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,]/) : [];
  return items
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

export type PinterestBoard = { accountId: string; boardId: string };

export type PostOptions = {
  name?: string;
  title?: string;
  altText?: string;
  youtubeWhoCanWatch?: string;
  youtubeMadeForKids?: boolean;
  pinterestBoards?: PinterestBoard[];
  pinterestLink?: string;
  tiktokPostMode?: string;
  tiktokWhoCanView?: string;
  tiktokAllowComments?: boolean;
  linkedinWhoCanSee?: string;
  aiGenerated?: boolean;
  topic?: string;
  campaign?: string;
  series?: string;
};

export type CreatePostInput = {
  accountIds: string[];
  caption: string;
  mediaLinks: string[];
  mediaIds: string[];
  when: string;
  timeZone: string;
  options: PostOptions;
};

/** The body of POST /posts: only what was filled in, in the shape Postwith's API describes. */
export function createPostBody(input: CreatePostInput, mediaIds: string[]): Json {
  const { options } = input;
  const body: Json = {
    caption: input.caption,
    accountIds: input.accountIds,
    when: input.when,
    timezone: input.timeZone,
  };
  if (mediaIds.length > 0) body['mediaId'] = mediaIds[0];
  if (mediaIds.length > 1) body['moreMediaIds'] = mediaIds.slice(1);
  for (const key of ['name', 'title', 'altText'] as const) {
    const value = options[key]?.trim();
    if (value) body[key] = value;
  }
  if (options.youtubeWhoCanWatch) {
    body['youtube'] = {
      whoCanWatch: options.youtubeWhoCanWatch,
      madeForKids: options.youtubeMadeForKids === true,
    };
  }
  const boards = (options.pinterestBoards ?? [])
    .map(record)
    .filter((item) => typeof item['accountId'] === 'string' && typeof item['boardId'] === 'string')
    .map((item) => ({ accountId: item['accountId'], boardId: item['boardId'] }));
  if (boards.length > 0) {
    const link = options.pinterestLink?.trim();
    body['pinterest'] = { boards, ...(link ? { link } : {}) };
  }
  const tiktok: Json = {};
  if (options.tiktokPostMode) tiktok['postMode'] = options.tiktokPostMode;
  if (options.tiktokWhoCanView) tiktok['whoCanView'] = options.tiktokWhoCanView;
  if (options.tiktokAllowComments !== undefined && options.tiktokAllowComments !== null) {
    tiktok['allowComments'] = options.tiktokAllowComments;
  }
  if (options.aiGenerated) tiktok['aiGenerated'] = true;
  if (Object.keys(tiktok).length > 0) body['tiktok'] = tiktok;
  if (options.aiGenerated) body['instagram'] = { aiGenerated: true };
  if (options.linkedinWhoCanSee) body['linkedin'] = { whoCanSee: options.linkedinWhoCanSee };
  const details: Json = {};
  for (const key of ['topic', 'campaign', 'series'] as const) {
    const value = options[key]?.trim();
    if (value) details[key] = value;
  }
  if (Object.keys(details).length > 0) body['labels'] = details;
  return body;
}

/**
 * Makes the post: adds any media links to Postwith first (in the order given), makes the draft with a version for each
 * account, then schedules it unless asked to keep it as a draft.
 */
export async function createPost(apiKey: string, input: CreatePostInput, schedule: boolean): Promise<Json> {
  if (input.accountIds.length === 0) throw new Error('Choose at least one account to post to.');
  if (input.caption.trim() === '') throw new Error('Write a caption for the post.');
  if (input.mediaLinks.length + input.mediaIds.length > 10) {
    throw new Error('A post takes one video, or up to 10 photos.');
  }
  const added: string[] = [];
  for (const link of input.mediaLinks) {
    const media = await addMediaFromLink(apiKey, link);
    if (typeof media['mediaId'] !== 'string') throw new Error(`Postwith couldn't add ${link}.`);
    added.push(media['mediaId']);
  }
  const draft = answer(
    await postwithRequest({
      apiKey,
      method: HttpMethod.POST,
      path: '/posts',
      body: createPostBody(input, [...added, ...input.mediaIds]),
    })
  );
  const postId = draft['postId'];
  if (!schedule || typeof postId !== 'string') return { ...draft, scheduled: false };
  const scheduled = answer(
    await postwithRequest({
      apiKey,
      method: HttpMethod.POST,
      path: `/posts/${encodeURIComponent(postId)}/schedule`,
    })
  );
  return {
    ...draft,
    scheduled: true,
    summary: typeof scheduled['summary'] === 'string' ? scheduled['summary'] : draft['summary'],
  };
}

/** Schedules, reads or cancels one post by its ID. */
export async function postAction(
  apiKey: string,
  postId: string,
  action: 'schedule' | 'get' | 'cancel'
): Promise<Json> {
  const id = postId.trim();
  if (id === '') throw new Error('Give the ID of the post. Create Post returns it as postId.');
  const path = `/posts/${encodeURIComponent(id)}${action === 'get' ? '' : `/${action}`}`;
  return answer(
    await postwithRequest({
      apiKey,
      method: action === 'get' ? HttpMethod.GET : HttpMethod.POST,
      path,
    })
  );
}
