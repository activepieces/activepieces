import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { twitch } from '../src';
import { banUser } from '../src/lib/actions/ban-user';
import { updateChatSettings } from '../src/lib/actions/update-chat-settings';
import { getChannelSchedule } from '../src/lib/actions/get-channel-schedule';
import { checkUserSubscription } from '../src/lib/actions/check-user-subscription';
import { getChatters } from '../src/lib/actions/get-chatters';
import { getGames } from '../src/lib/actions/get-games';
import { getPolls } from '../src/lib/actions/get-polls';
import { sendShoutout } from '../src/lib/actions/send-shoutout';
import { getStreamMarkers } from '../src/lib/actions/get-stream-markers';
import { createScheduleSegment } from '../src/lib/actions/create-schedule-segment';
import { twitchCustomApiCall } from '../src/lib/actions/custom-api-call';
import { streamStarted } from '../src/lib/triggers/stream-started';
import { createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { twitchCommon } from '../src/lib/common';
describe('twitchCommon.normalizeLogin', () => {
  it.each([
    ['loltyler1', 'loltyler1'],
    ['  LolTyler1 ', 'loltyler1'],
    ['@faker', 'faker'],
    ['https://twitch.tv/faker', 'faker'],
    ['https://www.twitch.tv/faker/', 'faker'],
    ['twitch.tv/faker?sr=a', 'faker'],
    ['https://www.twitch.tv/faker/videos', 'faker'],
    ['', ''],
    ['   ', ''],
    ['https://twitch.tv/', ''],
    ['bad login!', ''],
  ])('%s -> %s', (input, expected) => {
    expect(twitchCommon.normalizeLogin(input)).toBe(expected);
  });
});

describe('twitchCommon.normalizeLogins', () => {
  it('drops blanks, invalid entries and duplicates', () => {
    expect(
      twitchCommon.normalizeLogins(['Faker', 'https://twitch.tv/faker/', '', 'https://twitch.tv/', 42, 'shroud'])
    ).toEqual(['faker', 'shroud']);
  });
});

describe('twitchCommon.requireValidLogins', () => {
  it('returns no logins for a genuinely empty input', () => {
    expect(twitchCommon.requireValidLogins({ inputs: [], label: 'Usernames' })).toEqual([]);
    expect(twitchCommon.requireValidLogins({ inputs: ['', '  '], label: 'Usernames' })).toEqual([]);
  });

  it('keeps the valid logins when at least one survives', () => {
    expect(twitchCommon.requireValidLogins({ inputs: ['https://twitch.tv/', 'Faker'], label: 'Usernames' })).toEqual(['faker']);
  });

  it('rejects a supplied list when no entry is a valid login', () => {
    expect(() => twitchCommon.requireValidLogins({ inputs: ['https://twitch.tv/', 'not a name!'], label: 'Usernames' })).toThrow(
      'None of the Usernames is a valid Twitch username',
    );
  });
});

describe('twitchCommon.chunk', () => {
  it('splits 250 logins into 100/100/50', () => {
    const items = Array.from({ length: 250 }, (_, i) => `user${i}`);
    const chunks = twitchCommon.chunk({ items, size: 100 });
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(chunks.flat()).toEqual(items);
  });
  it('returns no chunks for an empty list', () => {
    expect(twitchCommon.chunk({ items: [], size: 100 })).toEqual([]);
  });
});

describe('twitchCommon.omitKeys', () => {
  it('strips deprecated fields and keeps the rest', () => {
    expect(
      twitchCommon.omitKeys({ item: { id: '1', tag_ids: [], tags: ['English'] }, keys: ['tag_ids'] })
    ).toEqual({ id: '1', tags: ['English'] });
  });
});

describe('round 3 helpers', () => {
  it('triState maps yes/no/empty', () => {
    expect(twitchCommon.triState('yes')).toBe(true);
    expect(twitchCommon.triState('no')).toBe(false);
    expect(twitchCommon.triState(undefined)).toBeUndefined();
    expect(twitchCommon.triState('')).toBeUndefined();
  });
  it('assertInteger checks ranges and passes undefined through', () => {
    expect(twitchCommon.assertInteger({ value: undefined, min: 1, max: 5, label: 'X' })).toBeUndefined();
    expect(twitchCommon.assertInteger({ value: 5, min: 1, max: 5, label: 'X' })).toBe(5);
    expect(() => twitchCommon.assertInteger({ value: 6, min: 1, max: 5, label: 'X' })).toThrow('between 1 and 5');
    expect(() => twitchCommon.assertInteger({ value: 1.5, min: 1, max: 5, label: 'X' })).toThrow();
  });
  it('compact drops only undefined', () => {
    expect(twitchCommon.compact({ a: undefined, b: false, c: 0, d: '' })).toEqual({ b: false, c: 0, d: '' });
  });
  it('idList dedupes, trims and enforces the max', () => {
    expect(twitchCommon.idList({ values: [' 1', '1', 2, ''], max: 5, label: 'IDs' })).toEqual(['1', '2']);
    expect(() => twitchCommon.idList({ values: ['1', '2'], max: 1, label: 'IDs' })).toThrow('at most 1');
  });
  it('requiredText and optionalText trim', () => {
    expect(twitchCommon.optionalText('  ')).toBeUndefined();
    expect(twitchCommon.requiredText({ value: ' a ', label: 'A' })).toBe('a');
    expect(() => twitchCommon.requiredText({ value: ' ', label: 'A' })).toThrow('A is required');
  });
  it('assertTextLength enforces 1..max', () => {
    expect(() => twitchCommon.assertTextLength({ value: 'abc', max: 2, label: 'T' })).toThrow();
    expect(() => twitchCommon.assertTextLength({ value: '  ', max: 2, label: 'T' })).toThrow();
  });
  it('validateLimitMax respects the per-action max', () => {
    expect(twitchCommon.validateLimitMax({ limit: undefined, max: 50 })).toBe(20);
    expect(() => twitchCommon.validateLimitMax({ limit: 51, max: 50 })).toThrow('between 1 and 50');
  });
});

const TOKEN_USER = { id: '111', login: 'me', display_name: 'Me' };

type SentRequest = Pick<Parameters<typeof httpClient.sendRequest>[0], 'method' | 'url' | 'body' | 'headers'>;

function mockTwitch(handler: (req: SentRequest) => { status: number; body: unknown }) {
  const calls: SentRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
    const sent = { method: req.method, url: req.url, body: req.body, headers: req.headers };
    calls.push(sent);
    if (sent.url === 'https://api.twitch.tv/helix/users') {
      return { status: 200, headers: {}, body: { data: [TOKEN_USER] } };
    }
    const res = handler(sent);
    if (res.status >= 400) {
      throw new HttpError(req.body, { status: res.status, responseBody: res.body });
    }
    return { status: res.status, headers: {}, body: res.body };
  });
  return calls;
}

function ctx(propsValue: Record<string, unknown>) {
  return { auth: { access_token: 'tok', client_id: 'cid' }, propsValue };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('moderation: ban_user', () => {
  it('defaults broadcaster and moderator to the token user and wraps the body in data', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [{ user_id: '222' }] } }));
    const result = await banUser.run(ctx({ user_id: ' 222 ', reason: 'spam' }));
    const ban = calls.find((c) => c.url.includes('/moderation/bans'));
    expect(ban?.method).toBe(HttpMethod.POST);
    expect(ban?.url).toBe('https://api.twitch.tv/helix/moderation/bans?broadcaster_id=111&moderator_id=111');
    expect(ban?.body).toEqual({ data: { user_id: '222', reason: 'spam' } });
    expect(ban?.headers?.['Client-ID']).toBe('cid');
    expect(result).toEqual({ user_id: '222' });
    expect(calls.filter((c) => c.url.endsWith('/users'))).toHaveLength(1);
  });
});

describe('moderation: moderator is always the token user', () => {
  it('no action exposes a Moderator ID input', () => {
    const withModeratorProp = Object.values(twitch.actions()).filter((action) => 'moderator_id' in action.props);
    expect(withModeratorProp.map((action) => action.name)).toEqual([]);
  });
  it('ignores a stray moderator_id and sends the token user', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [] } }));
    await getChatters.run(ctx({ broadcaster_id: '999', moderator_id: '555' }));
    expect(calls.find((c) => c.url.includes('/chat/chatters'))?.url).toContain('broadcaster_id=999&moderator_id=111');
  });
});

describe('moderation: update_chat_settings', () => {
  it('sends only changed modes, and a duration turns its mode on', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [{ slow_mode: true }] } }));
    await updateChatSettings.run(ctx({ broadcaster_id: '999', slow_mode_wait_time: 30, emote_mode: 'no' }));
    const patch = calls.find((c) => c.method === HttpMethod.PATCH);
    expect(patch?.url).toBe('https://api.twitch.tv/helix/chat/settings?broadcaster_id=999&moderator_id=111');
    expect(patch?.body).toEqual({ emote_mode: false, slow_mode: true, slow_mode_wait_time: 30 });
  });
  it('refuses an empty update before any request', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: {} }));
    await expect(updateChatSettings.run(ctx({}))).rejects.toThrow('at least one chat setting');
    expect(calls).toHaveLength(0);
  });
  it('refuses a duration with its mode turned off', async () => {
    mockTwitch(() => ({ status: 200, body: {} }));
    await expect(updateChatSettings.run(ctx({ slow_mode: 'no', slow_mode_wait_time: 10 }))).rejects.toThrow('duration');
  });
});

describe('schedule: get_channel_schedule', () => {
  it('returns an empty schedule on 404', async () => {
    mockTwitch(() => ({ status: 404, body: { message: 'Not Found' } }));
    const result = await getChannelSchedule.run(ctx({ broadcaster_id: '42' }));
    expect(result).toMatchObject({ broadcaster_id: '42', segments: [], count: 0, next_cursor: null });
  });
  it('rethrows other errors', async () => {
    mockTwitch(() => ({ status: 500, body: { message: 'boom' } }));
    await expect(getChannelSchedule.run(ctx({ broadcaster_id: '42' }))).rejects.toBeInstanceOf(HttpError);
  });
});

describe('schedule: create_schedule_segment', () => {
  it.each([[undefined], [null]])('sends the default duration when it is %s', async (duration) => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: { segments: [] } } }));
    await createScheduleSegment.run(ctx({ start_time: '2030-01-01T18:00:00Z', timezone: 'America/New_York', duration, is_recurring: 'yes' }));
    const post = calls.find((c) => c.url.includes('/schedule/segment'));
    expect(post?.body).toMatchObject({ duration: '240' });
  });
});

describe('custom_api_call', () => {
  const HELIX = 'https://api.twitch.tv/helix';

  function mockFetch({ status = 200, body = '{"ok":true}', headers = {} }: { status?: number; body?: string; headers?: Record<string, string> } = {}) {
    const sent: { url: string; method?: string; headers: Headers; body: unknown }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, method: init.method, headers: new Headers(init.headers), body: init.body });
      return new Response(status === 204 ? null : body, { status, headers });
    });
    return sent;
  }

  function callApi({ url, method = HttpMethod.GET, ...rest }: { url: string; method?: HttpMethod } & Record<string, unknown>) {
    return twitchCustomApiCall.run(ctx({ method, url: { url }, ...rest }));
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps its name and does not hide headers or the error output behind an output schema', () => {
    expect(twitchCustomApiCall.name).toBe('custom_api_call');
    expect(twitchCustomApiCall.outputSchema).toBeUndefined();
  });

  it.each([
    ['/streams', `${HELIX}/streams`],
    ['streams', `${HELIX}/streams`],
    [`${HELIX}/streams`, `${HELIX}/streams`],
    ['http://api.twitch.tv/helix/streams?first=5', `${HELIX}/streams?first=5`],
    ['https://id.twitch.tv/oauth2/validate', 'https://id.twitch.tv/oauth2/validate'],
    ['//example.com/x', `${HELIX}//example.com/x`],
  ])('calls %s with the access token over https', async (url, expected) => {
    const sent = mockFetch();
    const result = await callApi({ url });
    expect(sent.map((request) => request.url)).toEqual([expected]);
    expect(sent[0].headers.get('authorization')).toBe('Bearer tok');
    expect(sent[0].headers.get('client-id')).toBe('cid');
    expect(result).toMatchObject({ status: 200, body: { ok: true } });
    expect(result).toHaveProperty('headers');
  });

  it.each([
    'https://example.com/helix/users',
    'http://example.com/helix/users',
    'https://api.twitch.tv.evil.com/helix/users',
    'https://api.twitch.tv@evil.com/helix/users',
  ])('calls %s without the access token', async (url) => {
    const sent = mockFetch();
    await callApi({ url });
    expect(sent).toHaveLength(1);
    expect(new URL(sent[0].url).hostname).toBe(new URL(url).hostname);
    expect(sent[0].headers.has('authorization')).toBe(false);
    expect(sent[0].headers.has('client-id')).toBe(false);
  });

  it('replaces connection headers supplied by the user and joins header lists', async () => {
    const sent = mockFetch();
    await callApi({ url: '/streams', headers: { authorization: 'Bearer other', 'client-id': 'other', 'X-Trace': ['1', '2'] } });
    expect(sent[0].headers.get('authorization')).toBe('Bearer tok');
    expect(sent[0].headers.get('client-id')).toBe('cid');
    expect(sent[0].headers.get('x-trace')).toBe('1, 2');
  });

  it('sends every query value, number lists included', async () => {
    const sent = mockFetch();
    await callApi({ url: '/streams', queryParams: { first: 5, user_id: [1, 2], after: null } });
    expect(Object.fromEntries(new URL(sent[0].url).searchParams)).toEqual({ first: '5', user_id: '1,2', after: 'null' });
  });

  it('passes a raw text body through', async () => {
    const sent = mockFetch();
    await callApi({ url: '/polls', method: HttpMethod.POST, body_type: 'raw', body: { data: '{"a":1}' } });
    expect(sent[0].body).toBe('{"a":1}');
  });

  it.each([
    { url: '/moderation/chat', message_id: '' },
    { url: '/moderation/chat', message_id: ' ' },
    { url: 'moderation/chat/', message_id: null },
    { url: '/moderation/chat', message_id: undefined },
    { url: `${HELIX}/moderation/chat`, message_id: [] },
    { url: 'http://api.twitch.tv/helix/moderation/chat', message_id: '' },
  ])('refuses to delete a chat message when message_id is blank: %j', async ({ url, message_id }) => {
    const sent = mockFetch({ status: 204 });
    const queryParams = { broadcaster_id: '1', moderator_id: '1', message_id };
    await expect(callApi({ url, method: HttpMethod.DELETE, queryParams })).rejects.toThrow('message_id is empty');
    expect(await callApi({ url, method: HttpMethod.DELETE, queryParams, failsafe: true })).toEqual({
      response: { status: 0, body: expect.stringContaining('message_id is empty') },
      request: { body: undefined },
    });
    expect(sent).toHaveLength(0);
  });

  it('refuses a blank message_id written in the URL', async () => {
    const sent = mockFetch({ status: 204 });
    await expect(callApi({ url: '/moderation/chat?broadcaster_id=1&message_id=', method: HttpMethod.DELETE })).rejects.toThrow('message_id is empty');
    expect(sent).toHaveLength(0);
  });

  it.each([
    [{ message_id: 'abc' }, 'abc'],
    [{ message_id: [7] }, '7'],
    [{}, null],
  ])('deletes chat messages with %j', async (extra, expected) => {
    const sent = mockFetch({ status: 204 });
    await callApi({ url: '/moderation/chat', method: HttpMethod.DELETE, queryParams: { broadcaster_id: '1', ...extra } });
    expect(sent.map((request) => request.method)).toEqual(['DELETE']);
    expect(new URL(sent[0].url).searchParams.get('message_id')).toBe(expected);
  });

  it('returns a failed request as output when Return Error as Output is on', async () => {
    mockFetch({ status: 404, body: '{"message":"nope"}' });
    expect(await callApi({ url: 'https://example.com/x', failsafe: true })).toMatchObject({ response: { status: 404, body: { message: 'nope' } } });
  });

  it('names a binary calendar response output.ics', async () => {
    mockFetch({ body: 'BEGIN:VCALENDAR', headers: { 'content-type': 'text/calendar; charset=utf-8' } });
    const write = vi.fn(async () => 'file-url');
    await twitchCustomApiCall.run({
      ...ctx({ method: HttpMethod.GET, url: { url: '/schedule/icalendar' }, response_is_binary: true }),
      files: { write },
    });
    expect(write).toHaveBeenCalledWith({ fileName: 'output.ics', data: Buffer.from('BEGIN:VCALENDAR') });
  });
});

describe('subscriptions: check_user_subscription', () => {
  it('maps 404 to subscribed false', async () => {
    const calls = mockTwitch(() => ({ status: 404, body: { message: 'has no subscription' } }));
    const result = await checkUserSubscription.run(ctx({ broadcaster_id: '42' }));
    expect(result).toEqual({ subscribed: false, broadcaster_id: '42' });
    expect(calls.at(-1)?.url).toBe('https://api.twitch.tv/helix/subscriptions/user?broadcaster_id=42&user_id=111');
  });
});

describe('chat presence: get_chatters', () => {
  it('pages with first up to 1000 and the cursor, keeping total', async () => {
    const calls = mockTwitch((req) =>
      req.url.includes('after=c1')
        ? { status: 200, body: { data: [{ user_id: '3' }], pagination: {}, total: 3 } }
        : { status: 200, body: { data: [{ user_id: '1' }, { user_id: '2' }], pagination: { cursor: 'c1' }, total: 3 } }
    );
    const result = await getChatters.run(ctx({ limit: 1500 }));
    const pages = calls.filter((c) => c.url.includes('/chat/chatters'));
    expect(pages[0].url).toContain('first=1000');
    expect(pages[1].url).toContain('after=c1');
    expect(result).toEqual({ chatters: [{ user_id: '1' }, { user_id: '2' }, { user_id: '3' }], total: 3, count: 3, next_cursor: null });
  });
});

describe('free reads: get_games', () => {
  it('repeats query keys and refuses an empty lookup', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [] } }));
    await getGames.run(ctx({ names: ['Fortnite', 'Just Chatting'] }));
    expect(calls[0].url).toBe('https://api.twitch.tv/helix/games?name=Fortnite&name=Just+Chatting');
    await expect(getGames.run(ctx({}))).rejects.toThrow('between 1 and 100');
  });
});

describe('twitchCommon.unixToIso', () => {
  it('maps Twitch 0 / empty to null and Unix seconds to ISO', () => {
    expect(twitchCommon.unixToIso(0)).toBeNull();
    expect(twitchCommon.unixToIso('')).toBeNull();
    expect(twitchCommon.unixToIso('0')).toBeNull();
    expect(twitchCommon.unixToIso(1700000000)).toBe('2023-11-14T22:13:20.000Z');
    expect(twitchCommon.unixToIso('1700000000')).toBe('2023-11-14T22:13:20.000Z');
    expect(twitchCommon.unixToIso('2023-11-14T22:13:20Z')).toBe('2023-11-14T22:13:20.000Z');
  });
});

describe('markers: get_stream_markers', () => {
  function markerPage({ ids, cursor }: { ids: string[]; cursor?: string }) {
    return {
      data: [
        {
          user_id: '111',
          user_login: 'me',
          user_name: 'Me',
          videos: [
            {
              video_id: 'v1',
              markers: ids.map((id, i) => ({ id, position_seconds: i, URL: `https://twitch.tv/videos/v1?t=${i}s` })),
            },
          ],
        },
      ],
      pagination: cursor ? { cursor } : {},
    };
  }

  it('returns one flat item per marker and maps URL to url', async () => {
    mockTwitch(() => ({ status: 200, body: markerPage({ ids: ['m1', 'm2'] }) }));
    const result = await getStreamMarkers.run(ctx({ user_id: '111' }));
    expect(result).toEqual({
      markers: [
        { id: 'm1', position_seconds: 0, url: 'https://twitch.tv/videos/v1?t=0s', video_id: 'v1', user_id: '111', user_login: 'me', user_name: 'Me' },
        { id: 'm2', position_seconds: 1, url: 'https://twitch.tv/videos/v1?t=1s', video_id: 'v1', user_id: '111', user_login: 'me', user_name: 'Me' },
      ],
      count: 2,
      next_cursor: null,
    });
  });

  it('counts markers, not pages, and sizes first from the markers still needed', async () => {
    const ids = ({ from, count }: { from: number; count: number }) => Array.from({ length: count }, (_, i) => `m${from + i}`);
    const calls = mockTwitch((req) => {
      const q = new URL(req.url).searchParams;
      const first = Number(q.get('first'));
      return q.get('after') === 'c1'
        ? { status: 200, body: markerPage({ ids: ids({ from: 100, count: first }), cursor: 'c2' }) }
        : { status: 200, body: markerPage({ ids: ids({ from: 0, count: first }), cursor: 'c1' }) };
    });
    const result = await getStreamMarkers.run(ctx({ video_id: 'v1', limit: 150 }));
    const firsts = calls.map((c) => new URL(c.url).searchParams.get('first'));
    expect(firsts).toEqual(['100', '50']);
    expect(result).toMatchObject({ count: 150, next_cursor: 'c2' });
    expect(result).toHaveProperty('markers.length', 150);
  });

  it('stops at the default limit of 20 in one request', async () => {
    const calls = mockTwitch((req) => {
      const first = Number(new URL(req.url).searchParams.get('first'));
      return { status: 200, body: markerPage({ ids: Array.from({ length: first }, (_, i) => `m${i}`), cursor: 'c1' }) };
    });
    const result = await getStreamMarkers.run(ctx({ user_id: '111' }));
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).searchParams.get('first')).toBe('20');
    expect(result).toMatchObject({ count: 20 });
  });

  it('refuses both or neither of user_id and video_id', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: markerPage({ ids: [] }) }));
    await expect(getStreamMarkers.run(ctx({}))).rejects.toThrow('exactly one');
    await expect(getStreamMarkers.run(ctx({ user_id: '1', video_id: 'v' }))).rejects.toThrow('exactly one');
    expect(calls).toHaveLength(0);
  });
});

describe('polls: get_polls', () => {
  it('uses the token user as broadcaster and pages 20 at a time', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [{ id: 'p1' }], pagination: {} } }));
    const result = await getPolls.run(ctx({ poll_ids: ['p1'], limit: 50 }));
    const get = calls.find((c) => c.url.includes('/polls'));
    expect(get?.url).toBe('https://api.twitch.tv/helix/polls?broadcaster_id=111&id=p1&first=20');
    expect(result).toEqual({ polls: [{ id: 'p1' }], count: 1, next_cursor: null });
  });
});

describe('social: send_shoutout', () => {
  it('sends from the token user and returns built ids', async () => {
    const calls = mockTwitch(() => ({ status: 204, body: undefined }));
    const result = await sendShoutout.run(ctx({ to_broadcaster_id: '5' }));
    const post = calls.find((c) => c.url.includes('/chat/shoutouts'));
    expect(post?.method).toBe(HttpMethod.POST);
    expect(post?.url).toBe('https://api.twitch.tv/helix/chat/shoutouts?from_broadcaster_id=111&to_broadcaster_id=5&moderator_id=111');
    expect(result).toEqual({ success: true, from_broadcaster_id: '111', to_broadcaster_id: '5' });
  });
});

function memoryStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string): Promise<T | null> => {
      const value: unknown = data.get(key);
      return isPresent<T>(value) ? value : null;
    },
    put: async <T>(key: string, value: T) => {
      data.set(key, value);
      return value;
    },
    delete: async (key: string) => {
      data.delete(key);
    },
  };
}

function isPresent<T>(value: unknown): value is T {
  return value !== undefined;
}

function seenIds({ store }: { store: ReturnType<typeof memoryStore> }): string[] {
  const seen = store.data.get('seenStreams');
  return seen !== null && typeof seen === 'object' ? Object.keys(seen) : [];
}

function idsOf(result: unknown[]): unknown[] {
  return result.map((item) => (item !== null && typeof item === 'object' && 'id' in item ? item.id : undefined));
}

function liveStream({ i, startedAt }: { i: number; startedAt: string }) {
  return { id: `s${i}`, user_login: `user${i}`, started_at: startedAt, tag_ids: [], tags: ['English'] };
}

function triggerCtx({
  streamers,
  store = memoryStore(),
  isRepublish,
}: {
  streamers: unknown[];
  store?: ReturnType<typeof memoryStore>;
  isRepublish?: boolean;
}) {
  return {
    ...createMockPollingTriggerContext({ propsValue: { streamers } }),
    auth: { access_token: 'tok', client_id: 'cid', data: {} },
    store,
    isRepublish,
    files: { write: async () => 'file-url' },
  };
}

describe('trigger: stream_started', () => {
  it('makes no request and throws when every entry is blank or invalid', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [] } }));
    await expect(streamStarted.test(triggerCtx({ streamers: ['', '  ', 'https://twitch.tv/'] }))).rejects.toThrow('at least one valid Twitch username');
    expect(calls).toHaveLength(0);
  });

  it('splits more than 100 logins into requests of at most 100 with first=100', async () => {
    const calls = mockTwitch(() => ({ status: 200, body: { data: [] } }));
    const logins = Array.from({ length: 250 }, (_, i) => `user${i}`);
    await streamStarted.test(triggerCtx({ streamers: logins }));
    const streams = calls.filter((c) => c.url.startsWith('https://api.twitch.tv/helix/streams'));
    expect(streams).toHaveLength(3);
    const perRequest = streams.map((c) => new URL(c.url).searchParams);
    expect(perRequest.map((q) => q.getAll('user_login').length)).toEqual([100, 100, 50]);
    expect(perRequest.every((q) => q.get('first') === '100')).toBe(true);
    expect(perRequest.flatMap((q) => q.getAll('user_login'))).toEqual(logins);
  });

  it('returns every new live stream when more than 20 are live', async () => {
    const live = Array.from({ length: 30 }, (_, i) => liveStream({ i, startedAt: new Date(Date.UTC(2030, 0, 1, 0, i)).toISOString() }));
    mockTwitch(() => ({ status: 200, body: { data: live } }));
    const store = memoryStore();
    await store.put('seenStreams', {});
    const result = await streamStarted.run(triggerCtx({ streamers: live.map((s) => s.user_login), store }));
    expect(result).toHaveLength(30);
    expect(result[0]).not.toHaveProperty('tag_ids');
  });

  it('does not fire for streams already live when enabled, then fires each new stream once', async () => {
    let live = [liveStream({ i: 1, startedAt: '2030-01-01T00:00:00Z' })];
    mockTwitch(() => ({ status: 200, body: { data: live } }));
    const store = memoryStore();
    const context = triggerCtx({ streamers: ['user1', 'user2'], store });
    await streamStarted.onEnable(context);
    expect(seenIds({ store })).toEqual(['s1']);
    expect(await streamStarted.run(context)).toEqual([]);
    live = [liveStream({ i: 1, startedAt: '2030-01-01T00:00:00Z' }), liveStream({ i: 2, startedAt: '2030-01-01T01:00:00Z' })];
    expect(idsOf(await streamStarted.run(context))).toEqual(['s2']);
    expect(await streamStarted.run(context)).toEqual([]);
  });

  it('fires a stream that Helix lists late even if it started before one already seen', async () => {
    let live = [liveStream({ i: 2, startedAt: '2030-01-01T00:05:00Z' })];
    mockTwitch(() => ({ status: 200, body: { data: live } }));
    const store = memoryStore();
    await store.put('seenStreams', {});
    const context = triggerCtx({ streamers: ['user1', 'user2'], store });
    expect(idsOf(await streamStarted.run(context))).toEqual(['s2']);
    live = [liveStream({ i: 1, startedAt: '2030-01-01T00:04:00Z' }), liveStream({ i: 2, startedAt: '2030-01-01T00:05:00Z' })];
    expect(idsOf(await streamStarted.run(context))).toEqual(['s1']);
  });

  it('keeps its state on republish and clears it on a real disable', async () => {
    mockTwitch(() => ({ status: 200, body: { data: [liveStream({ i: 1, startedAt: '2030-01-01T00:00:00Z' })] } }));
    const store = memoryStore();
    await store.put('seenStreams', { s9: Date.now() });
    const republish = triggerCtx({ streamers: ['user1'], store, isRepublish: true });
    await streamStarted.onDisable(republish);
    await streamStarted.onEnable(republish);
    expect(seenIds({ store })).toEqual(['s9']);
    await streamStarted.onDisable(triggerCtx({ streamers: ['user1'], store }));
    expect(store.data.has('seenStreams')).toBe(false);
  });

  it('after an upgrade from lastPoll, still fires streams that started after the last check', async () => {
    mockTwitch(() => ({
      status: 200,
      body: { data: [liveStream({ i: 1, startedAt: '2030-01-01T00:00:00Z' }), liveStream({ i: 2, startedAt: '2030-01-01T02:00:00Z' })] },
    }));
    const store = memoryStore();
    await store.put('lastPoll', Date.parse('2030-01-01T01:00:00Z'));
    await streamStarted.onEnable(triggerCtx({ streamers: ['user1', 'user2'], store, isRepublish: true }));
    expect(store.data.has('lastPoll')).toBe(false);
    expect(idsOf(await streamStarted.run(triggerCtx({ streamers: ['user1', 'user2'], store })))).toEqual(['s2']);
  });

  it('forgets stream IDs not seen for a day', async () => {
    mockTwitch(() => ({ status: 200, body: { data: [] } }));
    const store = memoryStore();
    await store.put('seenStreams', { old: Date.now() - 25 * 60 * 60 * 1000, recent: Date.now() });
    await streamStarted.run(triggerCtx({ streamers: ['user1'], store }));
    expect(seenIds({ store })).toEqual(['recent']);
  });
});
