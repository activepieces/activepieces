import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import {
  createMockActionContext,
  InputPropertyMap,
} from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blotato, blotatoAuth } from '../src/index';
import { createPost } from '../src/lib/actions/create-post';
import { findPost } from '../src/lib/actions/find-post';
import { getPostStatus } from '../src/lib/actions/get-post-status';
import { getPublishedPost } from '../src/lib/actions/get-published-post';
import { getUsage } from '../src/lib/actions/get-usage';
import { getUser } from '../src/lib/actions/get-user';
import { listAccounts } from '../src/lib/actions/list-accounts';
import { listPinterestBoards } from '../src/lib/actions/list-pinterest-boards';
import { listPosts } from '../src/lib/actions/list-posts';
import { listSubaccounts } from '../src/lib/actions/list-subaccounts';
import { uploadFile } from '../src/lib/actions/upload-file';
import { uploadMedia } from '../src/lib/actions/upload-media';
import { assertBlotatoUrl } from '../src/lib/common/client';
import { buildPlatformTarget } from '../src/lib/common/platforms';

function runAction(
  action: { run: unknown },
  propsValue: Record<string, unknown>,
  auth: unknown = AUTH,
): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  if (typeof action.run !== 'function') {
    throw new Error('Action has no run method.');
  }
  return Promise.resolve(
    Reflect.apply(action.run, action, [{ ...base, propsValue, auth }]),
  );
}

function mockResponses(bodies: unknown[]) {
  const spy = vi.spyOn(httpClient, 'sendRequest');
  for (const body of bodies) {
    if (body instanceof Error) {
      spy.mockRejectedValueOnce(body);
    } else {
      spy.mockResolvedValueOnce({ status: 200, headers: {}, body });
    }
  }
  return spy;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('blotato piece metadata', () => {
  it('registers all 13 actions including custom_api_call', () => {
    expect(blotato.displayName).toBe('Blotato');
    expect(Object.keys(blotato.actions())).toEqual([
      'create_post',
      'get_post_status',
      'list_posts',
      'find_post',
      'get_published_post',
      'upload_media',
      'upload_file',
      'list_accounts',
      'list_subaccounts',
      'list_pinterest_boards',
      'get_user',
      'get_usage',
      'custom_api_call',
    ]);
  });
});

describe('blotatoAuth.validate', () => {
  it('validates against /users/me/accounts with followRedirects disabled', async () => {
    const validate = blotatoAuth.validate;
    if (!validate) {
      throw new Error('blotatoAuth.validate is missing.');
    }
    const spy = mockResponses([{ items: [] }]);
    const ok = await validate({ auth: ' test-key-123 ' });
    expect(ok).toEqual({ valid: true });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://backend.blotato.com/v2/users/me/accounts',
      headers: {
        'blotato-api-key': 'test-key-123',
        'x-blotato-client': 'activepieces',
      },
      followRedirects: false,
    });

    const empty = await validate({ auth: '   ' });
    expect(empty.valid).toBe(false);

    mockResponses([new Error('401 Unauthorized')]);
    const invalid = await validate({ auth: 'bad-key' });
    expect(invalid.valid).toBe(false);
  });
});

describe('buildPlatformTarget', () => {
  it('builds valid targets for all 12 supported platforms', () => {
    expect(
      buildPlatformTarget('facebook', {
        pageId: 'pg-1',
        mediaType: 'reel',
        link: 'https://example.com',
        isAiGenerated: 'true',
      }),
    ).toEqual({
      targetType: 'facebook',
      pageId: 'pg-1',
      mediaType: 'reel',
      link: 'https://example.com',
      isAiGenerated: true,
    });

    expect(buildPlatformTarget('linkedin', {})).toEqual({
      targetType: 'linkedin',
    });
    expect(buildPlatformTarget('linkedin', { pageId: 'org-1' })).toEqual({
      targetType: 'linkedin',
      pageId: 'org-1',
    });

    expect(
      buildPlatformTarget('instagram', {
        mediaType: 'story',
        altText: 'cover',
        isAiGenerated: false,
      }),
    ).toEqual({
      targetType: 'instagram',
      mediaType: 'story',
      altText: 'cover',
      isAiGenerated: false,
    });

    expect(
      buildPlatformTarget('pinterest', {
        boardId: 'bd-1',
        title: 'Pin',
        link: 'https://example.com',
        altText: 'alt',
      }),
    ).toEqual({
      targetType: 'pinterest',
      boardId: 'bd-1',
      title: 'Pin',
      link: 'https://example.com',
      altText: 'alt',
    });

    expect(
      buildPlatformTarget('youtube', {
        title: 'Demo',
        privacyStatus: 'unlisted',
        shouldNotifySubscribers: false,
        isMadeForKids: false,
        containsSyntheticMedia: true,
      }),
    ).toEqual({
      targetType: 'youtube',
      title: 'Demo',
      privacyStatus: 'unlisted',
      shouldNotifySubscribers: false,
      isMadeForKids: false,
      containsSyntheticMedia: true,
    });

    expect(buildPlatformTarget('slack', { channelId: 'C123' })).toEqual({
      targetType: 'slack',
      channelId: 'C123',
    });
    expect(
      buildPlatformTarget('discord', { channelId: 'D123', title: 'Update' }),
    ).toEqual({
      targetType: 'discord',
      channelId: 'D123',
      title: 'Update',
    });
    expect(
      buildPlatformTarget('googlebusiness', { locationId: 'loc-1' }),
    ).toEqual({
      targetType: 'googlebusiness',
      locationId: 'loc-1',
    });

    expect(
      buildPlatformTarget('tiktok', {
        privacyLevel: 'SELF_ONLY',
        disabledComments: false,
        disabledDuet: true,
        disabledStitch: false,
        isBrandedContent: false,
        isYourBrand: true,
        isAiGenerated: false,
      }),
    ).toEqual({
      targetType: 'tiktok',
      privacyLevel: 'SELF_ONLY',
      disabledComments: false,
      disabledDuet: true,
      disabledStitch: false,
      isBrandedContent: false,
      isYourBrand: true,
      isAiGenerated: false,
    });

    expect(
      buildPlatformTarget('threads', { replyControl: 'mentioned_only' }),
    ).toEqual({
      targetType: 'threads',
      replyControl: 'mentioned_only',
    });
    expect(buildPlatformTarget('bluesky', {})).toEqual({
      targetType: 'bluesky',
    });
    expect(buildPlatformTarget('twitter', {})).toEqual({
      targetType: 'twitter',
    });
  });

  it('rejects missing required fields, bad booleans, and unknown platforms', () => {
    expect(() => buildPlatformTarget('facebook', {})).toThrow('pageId');
    expect(() => buildPlatformTarget('pinterest', {})).toThrow('boardId');
    expect(() => buildPlatformTarget('slack', {})).toThrow('channelId');
    expect(() => buildPlatformTarget('discord', {})).toThrow('channelId');
    expect(() => buildPlatformTarget('googlebusiness', {})).toThrow(
      'locationId',
    );
    expect(() => buildPlatformTarget('youtube', { title: 'Demo' })).toThrow(
      'privacyStatus',
    );
    expect(() =>
      buildPlatformTarget('instagram', { isAiGenerated: 'maybe' }),
    ).toThrow('true or false');
    expect(() => buildPlatformTarget('myspace', {})).toThrow('not supported');
  });
});

describe('createPost', () => {
  it('publishes an Instagram post with media and target settings', async () => {
    const spy = mockResponses([
      { items: [{ id: 'acc-ig', platform: 'instagram', username: 'demo' }] },
      { postSubmissionId: 'sub-1' },
    ]);
    const future = new Date(Date.now() + 3600_000).toISOString();
    const out = await runAction(createPost, {
      accountId: 'acc-ig',
      text: 'Hello world',
      mediaUrls: ['https://cdn.blotato.com/photo.jpg'],
      scheduledTime: future,
      platformSettings: { altText: 'Hero shot', isAiGenerated: false },
    });

    expect(out).toEqual({ id: 'sub-1', postSubmissionId: 'sub-1' });
    expect(spy.mock.calls[0][0]).toMatchObject({
      headers: {
        'blotato-api-key': 'test-key',
        'x-blotato-client': 'activepieces',
      },
    });
    expect(spy.mock.calls[1][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://backend.blotato.com/v2/posts',
      headers: {
        'blotato-api-key': 'test-key',
        'x-blotato-client': 'activepieces',
        'Content-Type': 'application/json',
      },
      followRedirects: false,
      body: {
        post: {
          accountId: 'acc-ig',
          content: {
            platform: 'instagram',
            text: 'Hello world',
            mediaUrls: ['https://cdn.blotato.com/photo.jpg'],
          },
          target: {
            targetType: 'instagram',
            altText: 'Hero shot',
            isAiGenerated: false,
          },
        },
        scheduledTime: future,
      },
    });
  });

  it('enforces media requirements and future scheduledTime before posting', async () => {
    const spy = mockResponses([
      { items: [{ id: 'acc-ig', platform: 'instagram' }] },
    ]);
    await expect(
      runAction(createPost, {
        accountId: 'acc-ig',
        text: 'No media attached',
      }),
    ).rejects.toThrow('at least one media URL');
    expect(spy).toHaveBeenCalledTimes(1);

    mockResponses([{ items: [{ id: 'acc-x', platform: 'twitter' }] }]);
    await expect(
      runAction(createPost, {
        accountId: 'acc-x',
        text: 'Past post',
        scheduledTime: '2020-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow('in the future');
  });
});

describe('custom_api_call security guards', () => {
  it('allows relative and same-origin Blotato URLs when followRedirects is false', async () => {
    const customApiCall = blotato.getAction('custom_api_call');
    if (!customApiCall) {
      throw new Error('custom_api_call is missing.');
    }
    const spy = mockResponses([{ connectedAccounts: 3 }]);
    const out = await runAction(customApiCall, {
      method: HttpMethod.GET,
      url: { url: '/users/me/usage' },
      headers: {},
      queryParams: {},
      followRedirects: false,
    });

    expect(out).toMatchObject({ status: 200, body: { connectedAccounts: 3 } });
    expect(spy.mock.calls[0][0]).toMatchObject({
      url: 'https://backend.blotato.com/v2/users/me/usage',
      headers: {
        'blotato-api-key': 'test-key',
        'x-blotato-client': 'activepieces',
      },
      followRedirects: false,
    });
  });

  it('blocks foreign hosts, protocol-relative URLs, and credentials in URLs', () => {
    expect(() => assertBlotatoUrl('/users/me')).not.toThrow();
    expect(() =>
      assertBlotatoUrl('https://backend.blotato.com/v2/users/me'),
    ).not.toThrow();
    expect(() => assertBlotatoUrl('https://evil.example.com/v2/users/me')).toThrow();
    expect(() => assertBlotatoUrl('//evil.example.com/steal')).toThrow();
    expect(() => assertBlotatoUrl('/\\evil.example.com/steal')).toThrow();
    expect(() => assertBlotatoUrl('http://backend.blotato.com/v2/users/me')).toThrow();
    expect(() =>
      assertBlotatoUrl('https://user:pass@backend.blotato.com/v2/users/me'),
    ).toThrow();
  });

  it('rejects both followRedirects: true and omitted followRedirects', async () => {
    const customApiCall = blotato.getAction('custom_api_call');
    if (!customApiCall) {
      throw new Error('custom_api_call is missing.');
    }
    const spy = mockResponses([]);

    await expect(
      runAction(customApiCall, {
        method: HttpMethod.GET,
        url: { url: '/users/me' },
        followRedirects: true,
      }),
    ).rejects.toThrow('Set Follow redirects to false');

    await expect(
      runAction(customApiCall, {
        method: HttpMethod.GET,
        url: { url: '/users/me' },
      }),
    ).rejects.toThrow('Set Follow redirects to false');

    expect(spy).not.toHaveBeenCalled();
  });
});

describe('listPosts and search/read actions', () => {
  it('encodes repeated status and platform query parameters', async () => {
    const spy = mockResponses([{ items: [{ id: 'p1' }], cursor: 'next-1' }]);
    const out = await runAction(listPosts, {
      since: '2026-01-01T00:00:00Z',
      until: '2026-01-31T23:59:59Z',
      status: ['scheduled', 'published'],
      platform: ['instagram', 'linkedin'],
      source: 'all',
      limit: 25,
      cursor: 'prev-1',
    });

    expect(out).toEqual({
      items: [{ id: 'p1' }],
      cursor: 'next-1',
      count: 1,
    });
    expect(spy.mock.calls[0][0].url).toBe(
      'https://backend.blotato.com/v2/posts?since=2026-01-01T00%3A00%3A00.000Z&until=2026-01-31T23%3A59%3A59.000Z&status=scheduled&status=published&platform=instagram&platform=linkedin&source=all&limit=25&cursor=prev-1',
    );
  });

  it('rejects inverted date ranges and invalid page sizes', async () => {
    await expect(
      runAction(listPosts, {
        since: '2026-02-01T00:00:00Z',
        until: '2026-01-01T00:00:00Z',
      }),
    ).rejects.toThrow('on or after');
    await expect(runAction(listPosts, { limit: 300 })).rejects.toThrow('1 to 250');
  });

  it('fetches post status, searches published posts, and reads one published post', async () => {
    const spy = mockResponses([
      { postSubmissionId: 'sub-9', status: 'published', publicUrl: 'https://x.com/1' },
      { items: [{ id: 'pub-1', text: 'hello' }] },
      { publishedPost: { id: 'pub-1', postUrl: 'https://x.com/1' } },
    ]);

    const status = await runAction(getPostStatus, { postSubmissionId: 'sub-9' });
    expect(status).toMatchObject({ id: 'sub-9', status: 'published' });

    const found = await runAction(findPost, {
      query: 'hello',
      platform: 'twitter',
      limit: 5,
      sortBy: 'oldest',
    });
    expect(found).toEqual({ count: 1, items: [{ id: 'pub-1', text: 'hello' }] });
    expect(spy.mock.calls[1][0].queryParams).toEqual({
      query: 'hello',
      platform: 'twitter',
      limit: '5',
      sortBy: 'oldest',
    });

    const published = await runAction(getPublishedPost, {
      publishedPostId: 'pub-1',
    });
    expect(published).toEqual({ id: 'pub-1', postUrl: 'https://x.com/1' });

    await expect(
      runAction(getPostStatus, { postSubmissionId: '../evil' }),
    ).rejects.toThrow('valid Post Submission ID');
  });
});

describe('uploadFile and uploadMedia', () => {
  it('uploads binary files via presigned PUT without forwarding blotato-api-key', async () => {
    const payload = Buffer.from([137, 80, 78, 71]);
    const spy = mockResponses([
      {
        presignedUrl: 'https://uploads.storage.example/signed?sig=abc',
        publicUrl: 'https://cdn.blotato.com/media/cover.png',
      },
      '',
    ]);

    const out = await runAction(uploadFile, {
      file: { filename: 'cover.png', extension: 'png', data: payload },
    });

    expect(out).toEqual({
      id: 'https://cdn.blotato.com/media/cover.png',
      url: 'https://cdn.blotato.com/media/cover.png',
    });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://backend.blotato.com/v2/media/uploads',
      headers: {
        'blotato-api-key': 'test-key',
        'x-blotato-client': 'activepieces',
      },
      body: { filename: 'cover.png' },
    });
    expect(spy.mock.calls[1][0]).toMatchObject({
      method: HttpMethod.PUT,
      url: 'https://uploads.storage.example/signed?sig=abc',
      headers: { 'Content-Type': 'image/png' },
      body: payload,
      followRedirects: false,
    });
    expect(spy.mock.calls[1][0].headers).not.toHaveProperty('blotato-api-key');
    expect(spy.mock.calls[1][0].headers).not.toHaveProperty('x-blotato-client');
  });

  it('rejects empty files, invalid filenames, and non-HTTPS uploadMedia URLs', async () => {
    await expect(
      runAction(uploadFile, {
        file: { filename: 'empty.png', data: Buffer.alloc(0) },
      }),
    ).rejects.toThrow('non-empty file');

    await expect(
      runAction(uploadFile, {
        file: { filename: '../bad', data: Buffer.from('abc') },
      }),
    ).rejects.toThrow('filename with an extension');

    await expect(
      runAction(uploadMedia, { url: 'http://insecure.example/photo.jpg' }),
    ).rejects.toThrow('valid public HTTPS');

    const spy = mockResponses([{ url: 'https://cdn.blotato.com/media/1.jpg' }]);
    const media = await runAction(uploadMedia, {
      url: 'https://example.com/photo.jpg',
    });
    expect(media).toEqual({
      id: 'https://cdn.blotato.com/media/1.jpg',
      url: 'https://cdn.blotato.com/media/1.jpg',
    });
    expect(spy.mock.calls[0][0].body).toEqual({
      url: 'https://example.com/photo.jpg',
    });
  });
});

describe('getUser credential redaction and account/usage reads', () => {
  it('strips sensitive fields like apiKey from getUser output', async () => {
    mockResponses([
      {
        id: 'usr-1',
        apiKey: 'secret-should-never-leak',
        subscriptionStatus: 'active',
        subscriptionPlan: 'pro',
        isLegacyPlan: false,
        numAccountSlots: 20,
        numDmSlots: 5,
      },
    ]);

    const user = await runAction(getUser, {});
    expect(user).toEqual({
      id: 'usr-1',
      subscriptionStatus: 'active',
      subscriptionPlan: 'pro',
      isLegacyPlan: false,
      numAccountSlots: 20,
      numDmSlots: 5,
    });
    expect(user).not.toHaveProperty('apiKey');
  });

  it('reads usage, accounts, subaccounts, and Pinterest boards', async () => {
    const spy = mockResponses([
      { connectedAccounts: 4, monthlyContactsLimit: 1000 },
      { items: [{ id: '1', platform: 'facebook' }] },
      { items: [{ id: 'pg-1', name: 'Main Page' }] },
      { items: [{ id: 'bd-1', name: 'Ideas' }] },
    ]);

    expect(await runAction(getUsage, {})).toEqual({
      connectedAccounts: 4,
      monthlyContactsLimit: 1000,
    });
    expect(await runAction(listAccounts, {})).toEqual({
      count: 1,
      items: [{ id: '1', platform: 'facebook' }],
    });
    expect(await runAction(listSubaccounts, { accountId: '1' })).toEqual({
      count: 1,
      items: [{ id: 'pg-1', name: 'Main Page' }],
    });
    expect(await runAction(listPinterestBoards, { accountId: 'pin-1' })).toEqual({
      count: 1,
      items: [{ id: 'bd-1', name: 'Ideas' }],
    });
    expect(spy.mock.calls[3][0].queryParams).toEqual({ accountId: 'pin-1' });
  });
});

const AUTH = { secret_text: 'test-key' };
