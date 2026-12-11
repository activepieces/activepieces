import { HttpError } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postwith } from '../src/index';
import { addMediaFromLinkAction } from '../src/lib/actions/add-media-from-link';
import { cancelPostAction } from '../src/lib/actions/cancel-post';
import { createPostAction } from '../src/lib/actions/create-post';
import { getPostAction } from '../src/lib/actions/get-post';
import { listAccountsAction } from '../src/lib/actions/list-accounts';
import { postwithAuth } from '../src/lib/common/auth';
import { createPostBody, goesOut } from '../src/lib/common/client';
import { accountsDropdown, pinterestBoardsDropdown } from '../src/lib/common/props';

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

const KEY = 'pwk_test';
const AUTH = { type: AppConnectionType.SECRET_TEXT, secret_text: KEY };
const IG = '11111111-1111-4111-8111-111111111111';
const PIN = '22222222-2222-4222-8222-222222222222';
const MEDIA = '33333333-3333-4333-8333-333333333333';
const POST = '44444444-4444-4444-8444-444444444444';

function ok(body: unknown) {
  return { status: 200, headers: {}, body };
}

function call<T>(fn: (ctx: never) => Promise<T>, propsValue: Record<string, unknown>): Promise<T> {
  return Reflect.apply(fn, undefined, [{ auth: AUTH, propsValue }]);
}

function request(index: number) {
  return sendRequest.mock.calls[index][0];
}

const accounts = ok({
  data: {
    accounts: [
      { id: IG, network: 'Instagram', name: '@bakery', canPost: true },
      { id: PIN, network: 'Pinterest', name: 'Bakery', canPost: true },
      { id: 'gone', network: 'Facebook', name: 'Old page', canPost: false },
    ],
  },
  summary: '3 accounts.',
});

beforeEach(() => {
  sendRequest.mockReset();
});

describe('piece', () => {
  it('lists every action with a unique name', () => {
    const names = Object.keys(postwith.actions());
    expect(names).toEqual(
      expect.arrayContaining([
        'create_post',
        'schedule_post',
        'get_post',
        'cancel_post',
        'add_media_from_link',
        'list_accounts',
        'custom_api_call',
      ])
    );
  });
});

describe('auth', () => {
  const validate = (auth: string) =>
    Reflect.apply(postwithAuth.validate as (p: unknown) => Promise<{ valid: boolean; error?: string }>, undefined, [
      { auth },
    ]);

  it('turns down a key that is not a Postwith key without calling the API', async () => {
    const result = await validate('sk_live_123');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('pwk_');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('checks the key by listing accounts', async () => {
    sendRequest.mockResolvedValueOnce(accounts);
    expect(await validate(KEY)).toEqual({ valid: true });
    expect(request(0).url).toBe('https://api.postwith.app/v1/accounts');
    expect(request(0).headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it("passes on Postwith's own words when the key is turned down", async () => {
    sendRequest.mockRejectedValueOnce(
      new HttpError({}, { status: 401, responseBody: { error: { code: 'unauthorized', message: 'This API key was revoked.' } } })
    );
    expect(await validate(KEY)).toEqual({ valid: false, error: 'This API key was revoked.' });
  });
});

describe('dropdowns', () => {
  it('offers only accounts that can post, as "Network · name"', async () => {
    sendRequest.mockResolvedValueOnce(accounts);
    const result = await Reflect.apply(accountsDropdown.options, undefined, [{ auth: AUTH }, {}]);
    expect(result.options).toEqual([
      { label: 'Instagram · @bakery', value: IG },
      { label: 'Pinterest · Bakery', value: PIN },
    ]);
  });

  it('asks to connect first when there is no connection', async () => {
    const result = await Reflect.apply(accountsDropdown.options, undefined, [{ auth: undefined }, {}]);
    expect(result.disabled).toBe(true);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("offers the chosen Pinterest account's boards", async () => {
    sendRequest
      .mockResolvedValueOnce(accounts)
      .mockResolvedValueOnce(ok({ data: { boards: [{ boardId: '987', name: 'Cakes' }] } }));
    const result = await Reflect.apply(pinterestBoardsDropdown.options, undefined, [
      { auth: AUTH, accountIds: [IG, PIN] },
      {},
    ]);
    expect(request(1).url).toBe(`https://api.postwith.app/v1/accounts/${PIN}/boards`);
    expect(result.options).toEqual([{ label: 'Cakes', value: { accountId: PIN, boardId: '987' } }]);
  });
});

describe('create post', () => {
  it('adds the media links, makes the draft and schedules it', async () => {
    sendRequest
      .mockResolvedValueOnce(ok({ data: { mediaId: MEDIA } }))
      .mockResolvedValueOnce(ok({ data: { postId: POST, versions: [] }, summary: 'Draft made.' }))
      .mockResolvedValueOnce(ok({ data: { postId: POST }, summary: 'Scheduled for now.' }));
    const result = await call(createPostAction.run, {
      accountIds: [IG],
      caption: 'Fresh bread at 7',
      mediaLinks: ['https://example.com/bread.jpg'],
      when: 'now',
      timeZone: 'America/Chicago',
      schedule: true,
      topic: 'Bread',
    });
    expect(request(0)).toMatchObject({ method: 'POST', url: 'https://api.postwith.app/v1/media', body: { url: 'https://example.com/bread.jpg' } });
    expect(request(1)).toMatchObject({
      method: 'POST',
      url: 'https://api.postwith.app/v1/posts',
      body: {
        caption: 'Fresh bread at 7',
        accountIds: [IG],
        when: 'now',
        timezone: 'America/Chicago',
        mediaId: MEDIA,
        labels: { topic: 'Bread' },
      },
    });
    expect(request(2)).toMatchObject({ method: 'POST', url: `https://api.postwith.app/v1/posts/${POST}/schedule` });
    expect(result).toMatchObject({ postId: POST, scheduled: true, summary: 'Scheduled for now.' });
  });

  it('keeps a draft when Schedule it is off', async () => {
    sendRequest.mockResolvedValueOnce(ok({ data: { postId: POST, versions: [] }, summary: 'Draft made.' }));
    const result = await call(createPostAction.run, {
      accountIds: [IG],
      caption: 'Hello',
      when: 'now',
      schedule: false,
    });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ postId: POST, scheduled: false });
  });

  it('says what is missing in plain words', async () => {
    await expect(call(createPostAction.run, { accountIds: [], caption: 'Hi', when: 'now' })).rejects.toThrow(
      'Choose at least one account to post to.'
    );
    await expect(call(createPostAction.run, { accountIds: [IG], caption: ' ', when: 'now' })).rejects.toThrow(
      'Write a caption for the post.'
    );
    await expect(call(createPostAction.run, { accountIds: [IG], caption: 'Hi', when: 'later' })).rejects.toThrow(
      'Choose a date and time for the post, or set When to Now.'
    );
    await expect(
      call(createPostAction.run, { accountIds: [IG], caption: 'Hi', when: 'now', mediaLinks: ['http://example.com/a.jpg'] })
    ).rejects.toThrow('Postwith takes media from public https links.');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("passes on Postwith's message when the API turns the post down", async () => {
    sendRequest.mockRejectedValueOnce(
      new HttpError({}, { status: 400, responseBody: { error: { code: 'invalid_request', message: 'YouTube needs a title.' } } })
    );
    await expect(call(createPostAction.run, { accountIds: [IG], caption: 'Hi', when: 'now' })).rejects.toThrow(
      'YouTube needs a title.'
    );
  });
});

describe('post body and time', () => {
  it('sends only what was filled in', () => {
    const body = createPostBody(
      {
        accountIds: [IG, PIN],
        caption: 'Cakes',
        mediaLinks: [],
        mediaIds: [],
        when: 'now',
        timeZone: 'UTC',
        options: {
          title: 'Cakes',
          pinterestBoards: [{ accountId: PIN, boardId: '987' }],
          pinterestLink: 'https://example.com',
          youtubeWhoCanWatch: 'public',
          youtubeMadeForKids: false,
          aiGenerated: true,
        },
      },
      [MEDIA, 'second']
    );
    expect(body).toEqual({
      caption: 'Cakes',
      accountIds: [IG, PIN],
      when: 'now',
      timezone: 'UTC',
      mediaId: MEDIA,
      moreMediaIds: ['second'],
      title: 'Cakes',
      youtube: { whoCanWatch: 'public', madeForKids: false },
      pinterest: { boards: [{ accountId: PIN, boardId: '987' }], link: 'https://example.com' },
      tiktok: { aiGenerated: true },
      instagram: { aiGenerated: true },
    });
  });

  it('keeps an offset that was given and adds the zone offset otherwise', () => {
    expect(goesOut('now', undefined, 'UTC')).toBe('now');
    expect(goesOut('later', '2026-12-05T15:00:00.000Z', 'America/New_York')).toBe('2026-12-05T15:00:00.000Z');
    expect(goesOut('later', '2026-12-05T09:00', 'America/New_York')).toBe('2026-12-05T09:00:00-05:00');
    expect(goesOut('later', '2026-07-05T09:00', 'America/New_York')).toBe('2026-07-05T09:00:00-04:00');
  });
});

describe('other actions', () => {
  it('lists accounts', async () => {
    sendRequest.mockResolvedValueOnce(accounts);
    const result = await call(listAccountsAction.run, {});
    expect(result).toMatchObject({ accounts: [{ id: IG, network: 'Instagram', canPost: true }, {}, { canPost: false }] });
  });

  it('adds media from a link', async () => {
    sendRequest.mockResolvedValueOnce(ok({ data: { mediaId: MEDIA }, summary: 'Added.' }));
    expect(await call(addMediaFromLinkAction.run, { url: ' https://example.com/a.mp4 ' })).toEqual({
      mediaId: MEDIA,
      summary: 'Added.',
    });
  });

  it('gets and cancels a post by its ID', async () => {
    sendRequest
      .mockResolvedValueOnce(ok({ data: { postId: POST, status: 'scheduled', versions: [] } }))
      .mockResolvedValueOnce(ok({ data: { postId: POST, status: 'cancelled' }, summary: 'Cancelled.' }));
    expect(await call(getPostAction.run, { postId: POST })).toMatchObject({ status: 'scheduled' });
    expect(request(0)).toMatchObject({ method: 'GET', url: `https://api.postwith.app/v1/posts/${POST}` });
    expect(await call(cancelPostAction.run, { postId: POST })).toMatchObject({ status: 'cancelled' });
    expect(request(1)).toMatchObject({ method: 'POST', url: `https://api.postwith.app/v1/posts/${POST}/cancel` });
  });
});
