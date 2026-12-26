import { afterEach, describe, expect, it, vi } from 'vitest';
import { gravitec } from '../src';
import { addSubscriberTagAction } from '../src/lib/actions/add-subscriber-tag';
import { getNotificationStatisticsAction } from '../src/lib/actions/get-notification-statistics';
import { getSubscriberAction } from '../src/lib/actions/get-subscriber';
import { removeSubscriberTagAction } from '../src/lib/actions/remove-subscriber-tag';
import { sendPushNotificationAction } from '../src/lib/actions/send-push-notification';
import { setSubscriberAliasAction } from '../src/lib/actions/set-subscriber-alias';
import { gravitecAuth } from '../src/lib/auth';
import { GravitecApiError, gravitecApi } from '../src/lib/common/client';
import { APP_KEY, APP_SECRET, BASIC_TOKEN, call, makeContext, stubApi } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const AUTH = { username: APP_KEY, password: APP_SECRET };
const PUSH = { message: 'Sale starts now', redirectUrl: 'https://example.com/sale' };
const FUTURE = '2099-01-01T09:00:00Z';
const NO_MESSAGE = { httpStatus: 'FORBIDDEN', error: 'Preconditions failed!', errorDescription: 'There is no message with id: 1' };
const WRONG_SECRET = { httpStatus: 'FORBIDDEN', error: 'Incomplete by bad auth!', errorDescription: 'Wrong appKey or appSecret!' };
const UNKNOWN_KEY = { httpStatus: 'FORBIDDEN', error: 'Preconditions failed!', errorDescription: 'Site with this AppKey not found!' };
const KEY_SENTENCE =
  'Gravitec did not recognise the App Key. Copy the App Key and the App Secret again from the settings of your site in the Gravitec dashboard.';
const SECRET_SENTENCE = 'The App Secret does not match the App Key. Copy both again from the settings of your site in the Gravitec dashboard.';
const NOT_ACCEPTED_SENTENCE = 'Gravitec did not accept the App Key and App Secret. Copy both again from the settings of your site in the Gravitec dashboard.';

function push(props: Record<string, unknown>): Promise<unknown> {
  return call({ fn: sendPushNotificationAction.run, ctx: makeContext({ props: { ...PUSH, ...props } }) });
}

async function failure(promise: Promise<unknown>): Promise<Error> {
  const caught = await promise.then(
    () => undefined,
    (error: unknown) => error
  );
  if (!(caught instanceof Error)) {
    throw new Error('expected the call to fail');
  }
  return caught;
}

describe('piece', () => {
  it('tags every action for the builder and for agents, and has no triggers', () => {
    const all = Object.values(gravitec.actions());
    expect(all.some((action) => action.name === 'custom_api_call')).toBe(true);
    const actions = all.filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => [action.name, action.displayName, action.classification, action.aiMetadata?.idempotent])).toEqual([
      ['send_push_notification', 'Send Push Notification', 'WRITE', false],
      ['get_notification_statistics', 'Get Notification Statistics', 'READ', true],
      ['get_subscriber', 'Get Subscriber', 'READ', true],
      ['set_subscriber_alias', 'Set Subscriber Alias', 'WRITE', true],
      ['add_subscriber_tag', 'Add Tag to Subscriber', 'WRITE', true],
      ['remove_subscriber_tag', 'Remove Tag from Subscriber', 'WRITE', true],
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.aiMetadata?.description?.length, action.name).toBeGreaterThan(40);
    }
    expect(Object.keys(gravitec.triggers())).toEqual([]);
  });

  it('makes Send To a required choice with no default, and keeps rare options in Advanced', () => {
    const props = sendPushNotificationAction.props;
    expect(props.sendTo.required).toBe(true);
    expect(props.sendTo.defaultValue).toBeUndefined();
    expect(props.sendTo.options.options.map((option) => option.value)).toEqual(['all', 'tags', 'aliases', 'tokens', 'segment']);
    expect(props.recipients.required).toBe(false);
    expect(props.recipients.defaultValue).toBeUndefined();
    expect([props.sendAt.advanced, props.ttl.advanced, props.displayTime.advanced, props.pushTag.advanced, props.transactional.advanced]).toEqual([true, true, true, true, true]);
    expect([props.message.required, props.redirectUrl.required]).toEqual([true, true]);
  });
});

describe('connection', () => {
  it('names the two fields App Key and App Secret', () => {
    expect([gravitecAuth.username.displayName, gravitecAuth.password.displayName]).toEqual(['App Key', 'App Secret']);
  });

  it('checks the key and secret with one read of a notification, sent as HTTP Basic, and accepts "no such notification"', async () => {
    const calls = stubApi({ 'GET /messages/1': { status: 403, body: NO_MESSAGE } });
    expect(await call({ fn: gravitecAuth.validate, ctx: { auth: AUTH } })).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({});
    expect(calls[0].headers['authorization']).toBe(`Basic ${BASIC_TOKEN}`);
    expect(calls[0].body).toBeUndefined();
  });

  it('trims spaces pasted around the key and secret', () => {
    expect(gravitecApi.authHeader({ username: ` ${APP_KEY} `, password: `${APP_SECRET}\n` })).toEqual({ Authorization: `Basic ${BASIC_TOKEN}` });
  });

  it.each([
    [200, { status: 'DONE', send: 1 }],
    [400, { timestamp: '2026-01-01T00:00:00.000+00:00', status: 400, error: 'Bad Request', path: '/api/v3/messages/1' }],
    [403, { httpStatus: 'FORBIDDEN', error: 'Preconditions failed!', errorDescription: 'Site is disabled' }],
    [403, {}],
    [404, { message: 'Not found' }],
    [429, { message: 'Slow down' }],
    [500, '<html><body>Server error</body></html>'],
  ])('does not block the connection on HTTP %i with %j', async (status, body) => {
    stubApi({ 'GET /messages/1': { status, body } });
    expect(await call({ fn: gravitecAuth.validate, ctx: { auth: AUTH } })).toEqual({ valid: true });
  });

  it('does not block the connection when Gravitec cannot be reached', async () => {
    stubApi({
      'GET /messages/1': () => {
        throw new TypeError('fetch failed');
      },
    });
    expect(await call({ fn: gravitecAuth.validate, ctx: { auth: AUTH } })).toEqual({ valid: true });
  });

  it.each([
    [403, WRONG_SECRET, SECRET_SENTENCE],
    [403, { error: 'Incomplete by bad auth!' }, SECRET_SENTENCE],
    [403, UNKNOWN_KEY, KEY_SENTENCE],
    [401, {}, NOT_ACCEPTED_SENTENCE],
  ])('refuses the connection on HTTP %i with %j and says which value is wrong', async (status, body, sentence) => {
    stubApi({ 'GET /messages/1': { status, body } });
    expect(await call({ fn: gravitecAuth.validate, ctx: { auth: AUTH } })).toEqual({ valid: false, error: sentence });
  });
});

describe('send_push_notification: who gets it', () => {
  it('sends to all subscribers with neither audience nor segments in the request', async () => {
    const calls = stubApi({ 'POST /push': { id: 987654321 } });
    const result = await push({ sendTo: 'all' });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['authorization']).toBe(`Basic ${BASIC_TOKEN}`);
    expect(calls[0].headers['content-type']).toBe('application/json');
    expect(calls[0].query).toEqual({});
    expect(calls[0].body).toEqual({ payload: { message: 'Sale starts now', redirect_url: 'https://example.com/sale' } });
    expect(result).toEqual({ notification_id: '987654321', scheduled: false, send_to: 'all', recipient_count_requested: null });
  });

  it('treats blank rows as no recipients when sending to all', async () => {
    const calls = stubApi({ 'POST /push': { id: '12' } });
    await push({ sendTo: 'all', recipients: ['', '  '] });
    expect(Object.keys(Object(calls[0].body))).toEqual(['payload']);
  });

  it.each(['tags', 'aliases', 'tokens'])('sends to %s as one audience list, trimmed and without repeats', async (sendTo) => {
    const calls = stubApi({ 'POST /push': { id: '12' } });
    const result = await push({ sendTo, recipients: [' vip ', 'vip', '', 'Beta', 42] });
    expect(Object(calls[0].body)).toEqual({
      payload: { message: 'Sale starts now', redirect_url: 'https://example.com/sale' },
      audience: { [sendTo]: ['vip', 'Beta', '42'] },
    });
    expect(result).toEqual({ notification_id: '12', scheduled: false, send_to: sendTo, recipient_count_requested: 3 });
  });

  it('sends to one segment as a top-level list, without audience', async () => {
    const calls = stubApi({ 'POST /push': { id: '12' } });
    const result = await push({ sendTo: 'segment', recipients: ['Returning buyers'] });
    expect(Object(calls[0].body)).toEqual({
      payload: { message: 'Sale starts now', redirect_url: 'https://example.com/sale' },
      segments: ['Returning buyers'],
    });
    expect(result).toMatchObject({ send_to: 'segment', recipient_count_requested: 1 });
  });

  it('accepts a single mapped value in place of a list', async () => {
    const calls = stubApi({ 'POST /push': { id: '12' } });
    await push({ sendTo: 'aliases', recipients: 'customer-7' });
    expect(Object(calls[0].body).audience).toEqual({ aliases: ['customer-7'] });
  });

  it.each(['tags', 'aliases', 'tokens', 'segment'])('refuses to send to %s when Recipients ends up empty, so it never becomes a push to everyone', async (sendTo) => {
    const calls = stubApi({});
    const message = 'Recipients is empty, so nothing was sent. Add at least one entry, or set Send To to All Subscribers if you mean to reach everyone.';
    for (const recipients of [undefined, null, [], ['', '   '], '', [null], [{}]]) {
      await expect(push({ sendTo, recipients })).rejects.toThrow(message);
    }
    expect(calls).toHaveLength(0);
  });

  it('refuses when Send To is missing or not one of the choices', async () => {
    const calls = stubApi({});
    for (const sendTo of [undefined, null, '', 'everyone', 'ALL']) {
      await expect(push({ sendTo, recipients: ['vip'] })).rejects.toThrow('Choose who gets the push in Send To');
    }
    expect(calls).toHaveLength(0);
  });

  it('refuses All Subscribers while Recipients still has entries', async () => {
    const calls = stubApi({});
    await expect(push({ sendTo: 'all', recipients: ['vip'] })).rejects.toThrow('Send To is All Subscribers, but Recipients is not empty.');
    expect(calls).toHaveLength(0);
  });

  it('refuses more than 100 recipients and more than one segment', async () => {
    const calls = stubApi({ 'POST /push': { id: '12' } });
    const many = Array.from({ length: 101 }, (_, index) => `tag-${index}`);
    await expect(push({ sendTo: 'tags', recipients: many })).rejects.toThrow('Gravitec takes at most 100 entries per push, and Recipients has 101.');
    await expect(push({ sendTo: 'segment', recipients: ['One', 'Two'] })).rejects.toThrow('Gravitec sends to one segment per push.');
    expect(calls).toHaveLength(0);
    await push({ sendTo: 'tags', recipients: many.slice(0, 100) });
    expect(Object(calls[0].body).audience.tags).toHaveLength(100);
  });
});

describe('send_push_notification: the notification', () => {
  it('sends every optional field under its Gravitec name', async () => {
    const calls = stubApi({ 'POST /push': { id: '55' } });
    const result = await push({
      sendTo: 'tags',
      recipients: ['vip'],
      title: ' Big sale ',
      icon: 'https://example.com/icon.png',
      image: 'https://example.com/banner.jpg',
      buttons: [
        { title: 'Shop', url: 'https://example.com/shop' },
        { title: 'Later', url: 'http://example.com/later' },
        { title: '', url: ' ' },
      ],
      sendAt: FUTURE,
      ttl: 3600,
      displayTime: 0,
      pushTag: 'sale',
      transactional: true,
    });
    expect(calls[0].body).toEqual({
      payload: {
        message: 'Sale starts now',
        title: 'Big sale',
        redirect_url: 'https://example.com/sale',
        icon: 'https://example.com/icon.png',
        image: 'https://example.com/banner.jpg',
        buttons: [
          { title: 'Shop', url: 'https://example.com/shop' },
          { title: 'Later', url: 'http://example.com/later' },
        ],
      },
      audience: { tags: ['vip'] },
      ttl: 3600,
      display_time: 0,
      send_date: Date.parse(FUTURE),
      push_tag: 'sale',
      is_transactional: true,
    });
    expect(result).toEqual({ notification_id: '55', scheduled: true, send_to: 'tags', recipient_count_requested: 1 });
  });

  it('leaves out options that were not set, including Transactional when it is off', async () => {
    const calls = stubApi({ 'POST /push': { id: '55' } });
    await push({ sendTo: 'tokens', recipients: ['token-1'], title: '', icon: ' ', buttons: [], sendAt: '', ttl: null, pushTag: '', transactional: false });
    expect(calls[0].body).toEqual({
      payload: { message: 'Sale starts now', redirect_url: 'https://example.com/sale' },
      audience: { tokens: ['token-1'] },
    });
  });

  it('refuses a third button, half a button and a button link that is not a web address', async () => {
    const calls = stubApi({});
    const button = { title: 'Shop', url: 'https://example.com/shop' };
    await expect(push({ sendTo: 'all', buttons: [button, button, button] })).rejects.toThrow('Gravitec shows at most 2 buttons on a push. Remove 1.');
    await expect(push({ sendTo: 'all', buttons: [{ title: 'Shop' }] })).rejects.toThrow('Each button needs both a label and a link.');
    await expect(push({ sendTo: 'all', buttons: [{ title: 'Shop', url: 'example.com/shop' }] })).rejects.toThrow(
      'Button link must be a full web address that starts with https:// or http://.'
    );
    expect(calls).toHaveLength(0);
  });

  it('refuses a missing message and links that are not web addresses', async () => {
    const calls = stubApi({});
    await expect(push({ sendTo: 'all', message: '  ' })).rejects.toThrow('Message is required.');
    await expect(push({ sendTo: 'all', redirectUrl: '' })).rejects.toThrow('Link is required.');
    await expect(push({ sendTo: 'all', redirectUrl: 'javascript:alert(1)' })).rejects.toThrow('Link must be a full web address');
    await expect(push({ sendTo: 'all', icon: 'icon.png' })).rejects.toThrow('Icon URL must be a full web address');
    await expect(push({ sendTo: 'all', image: 'ftp://example.com/a.png' })).rejects.toThrow('Image URL must be a full web address');
    expect(calls).toHaveLength(0);
  });

  it('refuses a Send At in the past or one that is not a date', async () => {
    const calls = stubApi({});
    await expect(push({ sendTo: 'all', sendAt: '2020-01-01T00:00:00Z' })).rejects.toThrow('Send At is in the past.');
    await expect(push({ sendTo: 'all', sendAt: 'next tuesday' })).rejects.toThrow('Send At is not a date and time Gravitec can use.');
    expect(calls).toHaveLength(0);
  });

  it('refuses a Time to Live or Display Time outside 0 to 2419200 whole seconds', async () => {
    const calls = stubApi({});
    for (const ttl of [-1, 2419201, 1.5, '60']) {
      await expect(push({ sendTo: 'all', ttl })).rejects.toThrow('Time to Live must be a whole number of seconds from 0 to 2419200.');
    }
    await expect(push({ sendTo: 'all', displayTime: 2419201 })).rejects.toThrow('Display Time must be a whole number of seconds from 0 to 2419200.');
    expect(calls).toHaveLength(0);
  });

  it('fails when Gravitec answers 200 without a notification ID', async () => {
    stubApi({ 'POST /push': {} });
    await expect(push({ sendTo: 'all' })).rejects.toThrow('Gravitec answered without a notification ID, so it probably did not send the push.');
  });
});

describe('get_notification_statistics', () => {
  it('reads one push and renames send to sent', async () => {
    const calls = stubApi({
      'GET /messages/987654321': { status: 'DONE', send: 120, received: 100, clicked: 12, closed: 30, deliveryRate: 83.3, payload: { title: 'Big sale' } },
    });
    const result = await call({ fn: getNotificationStatisticsAction.run, ctx: makeContext({ props: { notificationId: ' 987654321 ' } }) });
    expect(calls[0].headers['authorization']).toBe(`Basic ${BASIC_TOKEN}`);
    expect(calls[0].query).toEqual({});
    expect(result).toEqual({ notification_id: '987654321', status: 'DONE', sent: 120, received: 100, clicked: 12, closed: 30, delivery_rate: 83.3 });
  });

  it('keeps the same columns when Gravitec leaves numbers out', async () => {
    stubApi({ 'GET /messages/12': { status: 'SCHEDULED' } });
    const result = await call({ fn: getNotificationStatisticsAction.run, ctx: makeContext({ props: { notificationId: 12 } }) });
    expect(result).toEqual({ notification_id: '12', status: 'SCHEDULED', sent: null, received: null, clicked: null, closed: null });
  });

  it('says the notification is not on this site when Gravitec has no message with that ID, without blaming the keys', async () => {
    stubApi({ 'GET /messages/42': { status: 403, body: { ...NO_MESSAGE, errorDescription: 'There is no message with id: 42' } } });
    const error = await failure(call({ fn: getNotificationStatisticsAction.run, ctx: makeContext({ props: { notificationId: '42' } }) }));
    expect(error.message).toBe(
      'Gravitec has no notification with that ID for this site. Use the Notification ID from the output of a Send Push Notification step.'
    );
    expect(error.message).not.toContain('App Key');
  });

  it('refuses a Notification ID that is blank or not digits only, before calling Gravitec', async () => {
    const calls = stubApi({});
    for (const notificationId of ['abc', '12/../push', '12 34', '1.5', '-1', '12a']) {
      await expect(call({ fn: getNotificationStatisticsAction.run, ctx: makeContext({ props: { notificationId } }) })).rejects.toThrow(
        'Notification ID must be digits only, such as 987654321. Use the Notification ID from the output of a Send Push Notification step.'
      );
    }
    await expect(call({ fn: getNotificationStatisticsAction.run, ctx: makeContext({ props: { notificationId: ' ' } }) })).rejects.toThrow('Notification ID is required.');
    expect(calls).toHaveLength(0);
  });
});

describe('subscribers', () => {
  it('get_subscriber returns flat yes/no answers for a token', async () => {
    const calls = stubApi({ 'GET /alias': { regIdExists: true, aliasExists: true, isActiveFollower: true, alias: 'customer-7' } });
    const result = await call({ fn: getSubscriberAction.run, ctx: makeContext({ props: { token: ' Token-A1 ' } }) });
    expect(calls[0].query).toEqual({ regId: 'Token-A1' });
    expect(result).toEqual({ token: 'Token-A1', exists: true, has_alias: true, alias: 'customer-7', is_active: true });
  });

  it('get_subscriber reports an unknown token without failing', async () => {
    stubApi({ 'GET /alias': { regIdExists: false } });
    expect(await call({ fn: getSubscriberAction.run, ctx: makeContext({ props: { token: 'nobody' } }) })).toEqual({
      token: 'nobody',
      exists: false,
      has_alias: null,
      alias: null,
      is_active: null,
    });
  });

  it('set_subscriber_alias posts the token and alias as query parameters with no body', async () => {
    const calls = stubApi({ 'POST /alias': { regIdExists: true } });
    const result = await call({ fn: setSubscriberAliasAction.run, ctx: makeContext({ props: { token: 'Token-A1', alias: 'Customer 7' } }) });
    expect(calls[0].query).toEqual({ regId: 'Token-A1', name: 'Customer 7' });
    expect(calls[0].body).toBeUndefined();
    expect(calls[0].headers['authorization']).toBe(`Basic ${BASIC_TOKEN}`);
    expect(result).toEqual({ reg_id_exists: true, token: 'Token-A1', alias: 'Customer 7', success: true });
  });

  it('add_subscriber_tag posts and remove_subscriber_tag deletes the same query', async () => {
    const calls = stubApi({ 'POST /tag': '', 'DELETE /tag': '' });
    const props = { token: 'Token-A1', tag: 'VIP' };
    expect(await call({ fn: addSubscriberTagAction.run, ctx: makeContext({ props }) })).toEqual({ token: 'Token-A1', tag: 'VIP', success: true });
    expect(await call({ fn: removeSubscriberTagAction.run, ctx: makeContext({ props }) })).toEqual({ token: 'Token-A1', tag: 'VIP', success: true });
    expect(calls.map((sent) => [sent.method, sent.path, sent.query, sent.body])).toEqual([
      ['POST', '/tag', { regId: 'Token-A1', name: 'VIP' }, undefined],
      ['DELETE', '/tag', { regId: 'Token-A1', name: 'VIP' }, undefined],
    ]);
  });

  it('refuses a blank token, alias or tag before calling Gravitec', async () => {
    const calls = stubApi({});
    await expect(call({ fn: getSubscriberAction.run, ctx: makeContext({ props: { token: '' } }) })).rejects.toThrow('Subscriber Token is required.');
    await expect(call({ fn: setSubscriberAliasAction.run, ctx: makeContext({ props: { token: 'Token-A1', alias: ' ' } }) })).rejects.toThrow('Alias is required.');
    await expect(call({ fn: addSubscriberTagAction.run, ctx: makeContext({ props: { token: 'Token-A1' } }) })).rejects.toThrow('Tag is required.');
    await expect(call({ fn: removeSubscriberTagAction.run, ctx: makeContext({ props: { tag: 'VIP' } }) })).rejects.toThrow('Subscriber Token is required.');
    expect(calls).toHaveLength(0);
  });
});

describe('errors', () => {
  it.each([
    [401, {}, NOT_ACCEPTED_SENTENCE],
    [403, WRONG_SECRET, SECRET_SENTENCE],
    [403, UNKNOWN_KEY, KEY_SENTENCE],
    [403, { errorMessage: 'Forbidden for this site.' }, 'Gravitec refused that: Forbidden for this site.'],
    [403, { error: 'Preconditions failed!' }, 'Gravitec refused that: Preconditions failed.'],
    [403, {}, 'Gravitec refused that (HTTP 403) and gave no reason.'],
    [404, {}, 'Gravitec could not find that. Check that the ID or token is right and belongs to this site.'],
    [400, { message: 'payload.message is required' }, 'Gravitec refused the request: payload.message is required.'],
    [422, { errorDescription: 'Segment not found' }, 'Gravitec refused the request: Segment not found.'],
    [422, { errors: ['Icon must be a .png', 'Title is too long'] }, 'Gravitec refused the request: Icon must be a .png Title is too long.'],
    [410, { description: 'Site is disabled' }, 'Gravitec refused the request: Site is disabled.'],
    [400, 'Bad regId', 'Gravitec refused the request: Bad regId.'],
    [400, '<html><body>Bad Request</body></html>', 'Gravitec answered with HTTP 400.'],
    [429, { message: 'Slow down' }, 'Gravitec rate limit reached. Try again later.'],
    [502, { message: 'upstream' }, 'Gravitec had a problem on its side (HTTP 502). Try again later.'],
  ])('turns HTTP %i with %j into a plain sentence', async (status, body, sentence) => {
    stubApi({ 'POST /push': { status, body } });
    const error = await failure(push({ sendTo: 'all' }));
    expect(error).toBeInstanceOf(GravitecApiError);
    expect(error.message).toBe(sentence);
  });

  it('passes the description of a 403 that is not about the keys through, and does not blame the keys', async () => {
    stubApi({
      'POST /push': {
        status: 403,
        body: { httpStatus: 'FORBIDDEN', error: 'Preconditions failed!', errorDescription: `Segment not found for ${APP_SECRET} (Basic ${BASIC_TOKEN})!` },
      },
    });
    const error = await failure(push({ sendTo: 'all' }));
    expect(error.message).toBe('Gravitec refused that: Segment not found for [hidden] (Basic [hidden]).');
    expect(error.message).not.toContain('App Key');
    expect(error.message).not.toContain('App Secret');
    expect(gravitecApi.isCredentialsRefusal(error)).toBe(false);
  });

  it('says so when Gravitec cannot be reached, without repeating the low-level error', async () => {
    stubApi({
      'POST /push': () => {
        throw new TypeError(`fetch failed for Basic ${BASIC_TOKEN}`);
      },
    });
    const error = await failure(push({ sendTo: 'all' }));
    expect(error.message).toBe(
      'Gravitec did not answer (network error or timeout). If this was a push, check the campaign history in Gravitec before you send it again.'
    );
    expect(error.cause).toBeUndefined();
  });

  it('never puts the App Secret or the Authorization header in a failed request error, even when Gravitec echoes them', async () => {
    stubApi({
      'POST /push': {
        status: 401,
        body: { errorMessage: `Bad credentials ${APP_KEY}:${APP_SECRET} (Authorization: Basic ${BASIC_TOKEN})`, authorization: `Basic ${BASIC_TOKEN}` },
      },
    });
    const error = await failure(push({ sendTo: 'all' }));
    const everything = [
      error.message,
      String(error),
      String(error.stack),
      JSON.stringify(error),
      JSON.stringify(Object.getOwnPropertyNames(error).map((name) => String(Object.getOwnPropertyDescriptor(error, name)?.value))),
    ].join('\n');
    expect(error.message).toContain('Gravitec did not accept the App Key and App Secret.');
    expect(error.message).toContain('[hidden]');
    expect(everything).not.toContain(APP_SECRET);
    expect(everything).not.toContain(BASIC_TOKEN);
    expect(error.cause).toBeUndefined();
    expect(Object.keys(error).sort()).toEqual(['name', 'status']);
  });

  it('never puts the credentials in step output', async () => {
    stubApi({
      'POST /push': { id: '55', secret: APP_SECRET },
      'GET /alias': { regIdExists: true, alias: 'customer-7' },
      'POST /tag': { ok: true },
    });
    const outputs = [
      await push({ sendTo: 'all' }),
      await call({ fn: getSubscriberAction.run, ctx: makeContext({ props: { token: 'Token-A1' } }) }),
      await call({ fn: addSubscriberTagAction.run, ctx: makeContext({ props: { token: 'Token-A1', tag: 'VIP' } }) }),
    ];
    expect(JSON.stringify(outputs)).not.toContain(APP_SECRET);
    expect(JSON.stringify(outputs)).not.toContain(BASIC_TOKEN);
  });
});
