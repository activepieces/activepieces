import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../src/lib/auth';
import { trackAction } from '../src/lib/actions/track';
import { screenAction } from '../src/lib/actions/screen';
import { pageAction } from '../src/lib/actions/page';
import { groupAction } from '../src/lib/actions/group';
import { listSegmentsAction } from '../src/lib/actions/list-segments';
import { listSubscriptionGroupsAction } from '../src/lib/actions/list-subscription-groups';
import { updateUserSubscriptionAction } from '../src/lib/actions/update-user-subscription';
import { updateManualSegmentAction } from '../src/lib/actions/update-manual-segment';
import { dittofeedClient } from '../src/lib/common/client';
import { identifyAction } from '../src/lib/actions/identify';
import { listDeliveriesAction } from '../src/lib/actions/list-deliveries';
import { getUserEventsAction } from '../src/lib/actions/get-user-events';
import { deleteUserAction } from '../src/lib/actions/delete-user';

const baseAuth = { apiKey: 'wk', baseUrl: 'http://df.local:3000/' };
const adminAuth = { ...baseAuth, adminApiKey: 'admin-key', workspaceId: 'ws-1' };

function mockSend({ body }: { body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function runAction({ action, auth, propsValue }: { action: { run: unknown }; auth: Record<string, unknown>; propsValue: Record<string, unknown> }) {
  if (typeof action.run !== 'function') {
    throw new Error('no run');
  }
  return Reflect.apply(action.run, action, [{ auth: { props: auth }, propsValue }]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authHeader', () => {
  it('adds Basic when missing', () => {
    expect(dittofeedClient.authHeader('abc')).toBe('Basic abc');
  });
  it('never doubles the prefix', () => {
    expect(dittofeedClient.authHeader('Basic abc')).toBe('Basic abc');
    expect(dittofeedClient.authHeader('basic abc')).toBe('basic abc');
  });
});

describe('normalizeBaseUrl', () => {
  it('strips trailing slashes and /api', () => {
    expect(dittofeedClient.normalizeBaseUrl('https://app.dittofeed.com/api/')).toBe('https://app.dittofeed.com');
    expect(dittofeedClient.normalizeBaseUrl('http://localhost:3000//')).toBe('http://localhost:3000');
  });
});

describe('identify', () => {
  it('rejects both or neither identity before calling', async () => {
    const spy = mockSend({ body: '' });
    await expect(runAction({ action: identifyAction, auth: baseAuth, propsValue: {} })).rejects.toThrow('User ID or an Anonymous ID');
    await expect(runAction({ action: identifyAction, auth: baseAuth, propsValue: { userId: 'u', anonymousId: 'a' } })).rejects.toThrow('not both');
    expect(spy).not.toHaveBeenCalled();
  });

  it('sends Basic auth to the normalized URL and returns a structured result', async () => {
    const spy = mockSend({ body: '' });
    const result = await runAction({ action: identifyAction, auth: baseAuth, propsValue: { anonymousId: 'anon-1', traits: { a: 1 } } });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('http://df.local:3000/api/public/apps/identify');
    expect(request.headers?.['Authorization']).toBe('Basic wk');
    expect(request.body).toMatchObject({ type: 'identify', anonymousId: 'anon-1', traits: { a: 1 } });
    expect(result).toMatchObject({ success: true, anonymousId: 'anon-1', userId: null });
  });

  it('maps a 401 to a friendly message', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: { message: 'bad key' } }));
    await expect(runAction({ action: identifyAction, auth: baseAuth, propsValue: { userId: 'u' } })).rejects.toThrow('check the API key');
  });
});

describe('workspace id guard', () => {
  it('admin action without workspaceId throws before any request', async () => {
    const spy = mockSend({ body: {} });
    await expect(runAction({ action: deleteUserAction, auth: { ...baseAuth, adminApiKey: 'admin-key' }, propsValue: { userId: 'u' } })).rejects.toThrow('Workspace ID is required');
    expect(spy).not.toHaveBeenCalled();
  });

  it('validate rejects an admin key without workspaceId before the admin call', async () => {
    const spy = mockSend({ body: '' });
    const result = await dittofeedAuth.validate?.({ auth: { ...baseAuth, adminApiKey: 'admin-key', workspaceId: undefined }, server: { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', mintOidcToken: async () => 'token' } });
    expect(result).toEqual({ valid: false, error: 'Workspace ID is required when an Admin API Key is set. Copy it from Dittofeed → Settings.' });
    expect(spy.mock.calls.every((call) => !String(call[0].url).includes('/api/admin'))).toBe(true);
  });
});

describe('admin actions', () => {
  it('fail without an admin key and send nothing', async () => {
    const spy = mockSend({ body: {} });
    await expect(runAction({ action: deleteUserAction, auth: baseAuth, propsValue: { userId: 'u' } })).rejects.toThrow('Admin API Key');
    expect(spy).not.toHaveBeenCalled();
  });

  it('delete_user is destructive and sends Bearer auth with workspaceId', async () => {
    expect(deleteUserAction.classification).toBe('DESTRUCTIVE');
    const spy = mockSend({ body: {} });
    await runAction({ action: deleteUserAction, auth: adminAuth, propsValue: { userId: 'u1' } });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('http://df.local:3000/api/admin/users');
    expect(request.headers?.['Authorization']).toBe('Bearer admin-key');
    expect(request.body).toEqual({ workspaceId: 'ws-1', userIds: ['u1'] });
  });

  it('list_deliveries rejects a limit above the cap', async () => {
    const spy = mockSend({ body: {} });
    await expect(runAction({ action: listDeliveriesAction, auth: adminAuth, propsValue: { limit: 101 } })).rejects.toThrow('1 to 100');
    expect(spy).not.toHaveBeenCalled();
  });

  it('get_user_events trims the response to the limit', async () => {
    const events = Array.from({ length: 10 }, (_, i) => ({ messageId: `m${i}` }));
    const spy = mockSend({ body: { events } });
    const result = await runAction({ action: getUserEventsAction, auth: adminAuth, propsValue: { userId: 'u1', limit: 3 } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ workspaceId: 'ws-1', userId: 'u1', limit: '3' });
    expect(result).toMatchObject({ count: 3 });
  });
});

type AuthProps = { apiKey: string; baseUrl: string; adminApiKey?: string; workspaceId?: string };

function withAuth<T extends object>({ context, props }: { context: T; props: AuthProps }) {
  return { ...context, auth: { type: AppConnectionType.CUSTOM_AUTH as const, props } };
}

function lastRequest(spy: ReturnType<typeof mockSend>) {
  expect(spy).toHaveBeenCalledTimes(1);
  return spy.mock.calls[0][0];
}

describe('public event actions: request shape', () => {
  it('track posts type, event, properties and an ISO timestamp', async () => {
    const spy = mockSend({ body: '' });
    const context = withAuth({ context: createMockActionContext<typeof trackAction.props>({ propsValue: { userId: ' u1 ', anonymousId: undefined, event: 'Signup', properties: { plan: 'pro' }, timestamp: '2026-01-31T12:00:00+02:00' } }), props: { apiKey: 'Basic wk', baseUrl: 'df.example.com/api/' } });
    const result = await trackAction.run(context);
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe('https://df.example.com/api/public/apps/track');
    expect(request.headers?.['Authorization']).toBe('Basic wk');
    expect(request.headers?.['Content-Type']).toBe('application/json');
    expect(request.body).toEqual({ type: 'track', messageId: expect.any(String), userId: 'u1', event: 'Signup', properties: { plan: 'pro' }, timestamp: '2026-01-31T10:00:00.000Z' });
    expect(result).toMatchObject({ success: true, event: 'Signup', userId: 'u1', anonymousId: null });
  });

  it('track rejects a bad timestamp before calling', async () => {
    const spy = mockSend({ body: '' });
    const context = withAuth({ context: createMockActionContext<typeof trackAction.props>({ propsValue: { userId: 'u1', anonymousId: undefined, event: 'E', properties: undefined, timestamp: 'not a date' } }), props: baseAuth });
    await expect(trackAction.run(context)).rejects.toThrow('ISO 8601');
    expect(spy).not.toHaveBeenCalled();
  });

  it('track rejects a date that does not exist on the calendar before calling', async () => {
    const spy = mockSend({ body: '' });
    const context = withAuth({ context: createMockActionContext<typeof trackAction.props>({ propsValue: { userId: 'u1', anonymousId: undefined, event: 'E', properties: undefined, timestamp: '2026-02-30' } }), props: baseAuth });
    await expect(trackAction.run(context)).rejects.toThrow('ISO 8601');
    expect(spy).not.toHaveBeenCalled();
  });

  it('screen, page and group hit their own paths with their own type', async () => {
    const auth = { apiKey: 'BASIC wk', baseUrl: 'http://df.local:3000' };
    const cases = [
      { run: () => screenAction.run(withAuth({ context: createMockActionContext<typeof screenAction.props>({ propsValue: { userId: undefined, anonymousId: 'a1', name: 'Home', properties: undefined, timestamp: undefined } }), props: auth })), path: 'screen', body: { type: 'screen', anonymousId: 'a1', name: 'Home' } },
      { run: () => pageAction.run(withAuth({ context: createMockActionContext<typeof pageAction.props>({ propsValue: { userId: 'u1', anonymousId: undefined, name: 'Pricing', properties: { url: '/p' }, timestamp: undefined } }), props: auth })), path: 'page', body: { type: 'page', userId: 'u1', name: 'Pricing', properties: { url: '/p' } } },
      { run: () => groupAction.run(withAuth({ context: createMockActionContext<typeof groupAction.props>({ propsValue: { userId: 'u1', anonymousId: undefined, groupId: 'acme', traits: { size: 5 }, timestamp: undefined } }), props: auth })), path: 'group', body: { type: 'group', userId: 'u1', groupId: 'acme', traits: { size: 5 } } },
    ];
    for (const testCase of cases) {
      const spy = mockSend({ body: '' });
      await testCase.run();
      const request = lastRequest(spy);
      expect(request.method).toBe(HttpMethod.POST);
      expect(request.url).toBe(`http://df.local:3000/api/public/apps/${testCase.path}`);
      expect(request.headers?.['Authorization']).toBe('BASIC wk');
      expect(request.body).toMatchObject(testCase.body);
      expect(request.body).not.toHaveProperty(testCase.body.type === 'screen' ? 'userId' : 'anonymousId');
      spy.mockRestore();
    }
  });

  it('messageIds are unique per call', async () => {
    const spy = mockSend({ body: '' });
    const make = () => withAuth({ context: createMockActionContext<typeof identifyAction.props>({ propsValue: { userId: 'u', anonymousId: undefined, traits: undefined, timestamp: undefined } }), props: baseAuth });
    await identifyAction.run(make());
    await identifyAction.run(make());
    const ids = spy.mock.calls.map((call) => Reflect.get(Object(call[0].body), 'messageId'));
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('a network failure says the event may still have been applied and leaks no key', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('socket hang up'));
    const context = withAuth({ context: createMockActionContext<typeof identifyAction.props>({ propsValue: { userId: 'u', anonymousId: undefined, traits: undefined, timestamp: undefined } }), props: { apiKey: 'secret-write-key', baseUrl: 'http://df.local:3000' } });
    const error = await identifyAction.run(context).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain('may still have been applied');
    expect(String(error)).not.toContain('secret-write-key');
    expect(Object.keys(Object(error))).not.toContain('body');
  });
});

describe('admin actions: request shape', () => {
  it('list_segments GETs segments with workspaceId and caps at 500', async () => {
    const segments = Array.from({ length: 501 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, definition: { entryNode: { type: 'Manual' } } }));
    const spy = mockSend({ body: { segments } });
    const result = await listSegmentsAction.run(withAuth({ context: createMockActionContext<typeof listSegmentsAction.props>({ propsValue: {} }), props: adminAuth }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('http://df.local:3000/api/admin/segments');
    expect(request.headers?.['Authorization']).toBe('Bearer admin-key');
    expect(request.queryParams).toEqual({ workspaceId: 'ws-1' });
    expect(request.body).toBeUndefined();
    expect(result).toMatchObject({ count: 500, truncated: true, segments: expect.arrayContaining([expect.objectContaining({ id: 's0', name: 'S0', type: 'Manual' })]) });
  });

  it('list_subscription_groups fails clearly on an unexpected body', async () => {
    const spy = mockSend({ body: 'oops' });
    await expect(listSubscriptionGroupsAction.run(withAuth({ context: createMockActionContext<typeof listSubscriptionGroupsAction.props>({ propsValue: {} }), props: { ...adminAuth, adminApiKey: 'Bearer admin-key', workspaceId: 'ws-1' } }))).rejects.toThrow('text instead of JSON');
    const request = lastRequest(spy);
    expect(request.url).toBe('http://df.local:3000/api/admin/subscription-groups');
    expect(request.headers?.['Authorization']).toBe('Bearer admin-key');
    expect(request.queryParams).toEqual({ workspaceId: 'ws-1' });
  });

  it('list_subscription_groups returns an empty list as empty', async () => {
    mockSend({ body: { subscriptionGroups: [] } });
    const result = await listSubscriptionGroupsAction.run(withAuth({ context: createMockActionContext<typeof listSubscriptionGroupsAction.props>({ propsValue: {} }), props: { ...adminAuth, adminApiKey: 'Bearer admin-key', workspaceId: 'ws-1' } }));
    expect(result).toEqual({ subscriptionGroups: [], count: 0, truncated: false });
  });

  it('update_user_subscription PUTs a boolean change for yes and no', async () => {
    for (const [subscribed, value] of [['yes', true], ['no', false]] as const) {
      const spy = mockSend({ body: {} });
      const result = await updateUserSubscriptionAction.run(withAuth({ context: { ...createMockActionContext({ propsValue: {} }), propsValue: { userId: ' u1 ', subscriptionGroupId: 'sg1', subscribed } }, props: adminAuth }));
      const request = lastRequest(spy);
      expect(request.method).toBe(HttpMethod.PUT);
      expect(request.url).toBe('http://df.local:3000/api/admin/subscription-groups/assignments');
      expect(request.body).toEqual({ workspaceId: 'ws-1', userUpdates: [{ userId: 'u1', changes: { sg1: value } }] });
      expect(result).toEqual({ success: true, userId: 'u1', subscriptionGroupId: 'sg1', subscribed: value });
      spy.mockRestore();
    }
  });

  it('update_user_subscription rejects a non yes/no value before calling', async () => {
    const spy = mockSend({ body: {} });
    await expect(updateUserSubscriptionAction.run(withAuth({ context: { ...createMockActionContext({ propsValue: {} }), propsValue: { userId: 'u1', subscriptionGroupId: 'sg1', subscribed: 'true' } }, props: adminAuth }))).rejects.toThrow('"yes" or "no"');
    expect(spy).not.toHaveBeenCalled();
  });

  it('update_manual_segment POSTs deduplicated ids with append', async () => {
    const spy = mockSend({ body: {} });
    const result = await updateManualSegmentAction.run(withAuth({ context: { ...createMockActionContext({ propsValue: {} }), propsValue: { segmentId: 'seg1', userIds: ['a', ' a ', 'b', '', 7] } }, props: adminAuth }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.url).toBe('http://df.local:3000/api/admin/segments/manual-segment/update');
    expect(request.body).toEqual({ workspaceId: 'ws-1', segmentId: 'seg1', userIds: ['a', 'b', '7'], append: true });
    expect(result).toMatchObject({ count: 3 });
  });

  it('update_manual_segment rejects 1001 ids and an empty list before calling', async () => {
    const spy = mockSend({ body: {} });
    const many = Array.from({ length: 1001 }, (_, i) => `u${i}`);
    await expect(updateManualSegmentAction.run(withAuth({ context: { ...createMockActionContext({ propsValue: {} }), propsValue: { segmentId: 's', userIds: many } }, props: adminAuth }))).rejects.toThrow('at most 1000');
    await expect(updateManualSegmentAction.run(withAuth({ context: { ...createMockActionContext({ propsValue: {} }), propsValue: { segmentId: 's', userIds: [' '] } }, props: adminAuth }))).rejects.toThrow('at least one');
    expect(spy).not.toHaveBeenCalled();
  });

  it('list_deliveries sends filters, slices to limit and returns the cursor', async () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ userId: 'u1', status: 'sent', templateId: `t${i}` }));
    const spy = mockSend({ body: { items, cursor: 'next-1' } });
    const result = await listDeliveriesAction.run(withAuth({ context: createMockActionContext<typeof listDeliveriesAction.props>({ propsValue: { userId: 'u1', limit: 5, cursor: 'c0' } }), props: adminAuth }));
    const request = lastRequest(spy);
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe('http://df.local:3000/api/admin/deliveries');
    expect(request.queryParams).toEqual({ workspaceId: 'ws-1', userId: 'u1', limit: '5', cursor: 'c0' });
    expect(result).toMatchObject({ count: 5, nextCursor: 'next-1' });
  });

  it('list_deliveries rejects 0 and 2.5 as limits', async () => {
    const spy = mockSend({ body: {} });
    for (const limit of [0, 2.5]) {
      await expect(listDeliveriesAction.run(withAuth({ context: createMockActionContext<typeof listDeliveriesAction.props>({ propsValue: { userId: undefined, limit, cursor: undefined } }), props: adminAuth }))).rejects.toThrow('1 to 100');
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('get_user_events defaults the limit to 25', async () => {
    const spy = mockSend({ body: { items: Array.from({ length: 40 }, (_, i) => ({ messageId: `m${i}` })) } });
    const result = await getUserEventsAction.run(withAuth({ context: createMockActionContext<typeof getUserEventsAction.props>({ propsValue: { userId: 'u1', limit: undefined } }), props: adminAuth }));
    expect(lastRequest(spy).queryParams).toEqual({ workspaceId: 'ws-1', userId: 'u1', limit: '25' });
    expect(result).toMatchObject({ count: 25 });
  });

  it('a 500 keeps the vendor body in responseBody, not body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 500, responseBody: { message: 'boom' } }));
    const error = await listSegmentsAction.run(withAuth({ context: createMockActionContext<typeof listSegmentsAction.props>({ propsValue: {} }), props: adminAuth })).catch((e: unknown) => e);
    expect(String(error)).toContain('status 500 (boom)');
    expect(String(error)).not.toContain('admin-key');
    expect(Reflect.get(Object(error), 'responseBody')).toEqual({ message: 'boom' });
    expect(Reflect.get(Object(error), 'body')).toBeUndefined();
  });

  it('every admin action refuses to run without an admin key', async () => {
    const spy = mockSend({ body: {} });
    const noAdmin = { apiKey: 'wk', baseUrl: 'http://df.local:3000', adminApiKey: '  ' };
    await expect(listSegmentsAction.run(withAuth({ context: createMockActionContext<typeof listSegmentsAction.props>({ propsValue: {} }), props: noAdmin }))).rejects.toThrow('Admin API Key');
    await expect(listSubscriptionGroupsAction.run(withAuth({ context: createMockActionContext<typeof listSubscriptionGroupsAction.props>({ propsValue: {} }), props: noAdmin }))).rejects.toThrow('Admin API Key');
    await expect(getUserEventsAction.run(withAuth({ context: createMockActionContext<typeof getUserEventsAction.props>({ propsValue: { userId: 'u', limit: undefined } }), props: noAdmin }))).rejects.toThrow('Admin API Key');
    expect(spy).not.toHaveBeenCalled();
  });

  it('flags: delete_user is destructive + idempotent, list actions are read/search', () => {
    expect(deleteUserAction.aiMetadata?.idempotent).toBe(true);
    expect(listSegmentsAction.classification).toBe('SEARCH');
    expect(listSubscriptionGroupsAction.classification).toBe('SEARCH');
    expect(listDeliveriesAction.classification).toBe('SEARCH');
    expect(getUserEventsAction.classification).toBe('SEARCH');
  });
});

describe('auth validate', () => {
  const server = { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:4200', mintOidcToken: async () => 'token' };

  it('rejects a 401 on the write key', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: {} }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'bad', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('rejects a 400 whose body says the key is invalid', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: { message: 'Invalid write key' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'bad', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('rejects an auth-worded 400', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: { message: 'Missing authorization header' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'bad', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('rejects an unrecognised 400', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: { message: 'Bad Request' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'k', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('rejects a body-validation 400 on the empty batch', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: { statusCode: 400, message: 'body/batch must NOT have fewer than 1 items' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'k', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('rejects an HTML 400 page', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 400, responseBody: '<html><body>Bad Request</body></html>' }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'k', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('accepts a 2xx on the empty batch', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 204, headers: {}, body: '' });
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'k', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toEqual({ valid: true });
  });

  it('says to check the write key on 401', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: { message: 'InvalidWriteKey' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'bad', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toEqual({ valid: false, error: 'Dittofeed rejected the Public Write Key: check the write key in the connection.' });
  });

  it('rejects a 401 on the empty batch', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 401, responseBody: { message: 'Unauthorized' } }));
    const result = await dittofeedAuth.validate?.({ auth: { apiKey: 'bad', baseUrl: 'http://df.local:3000', adminApiKey: undefined, workspaceId: undefined }, server });
    expect(result).toMatchObject({ valid: false });
  });

  it('checks the admin key when one is set', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 204, headers: {}, body: '' })
      .mockRejectedValueOnce(new HttpError({}, { status: 403, responseBody: {} }));
    const result = await dittofeedAuth.validate?.({ auth: adminAuth, server });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][0].body).toEqual({ batch: [] });
    expect(result).toMatchObject({ valid: false });
  });
});

describe('preflight fixes', () => {
  const props = { apiKey: 'wk', baseUrl: 'http://df.local:3000', adminApiKey: 'admin-key', workspaceId: 'ws-1' };

  function dropdownOptions({ prop, auth }: { prop: { options: unknown }; auth: unknown }) {
    if (typeof prop.options !== 'function') {
      throw new Error('no options');
    }
    return Reflect.apply(prop.options, prop, [{ auth }, {}]);
  }

  it('parseUserIds accepts an array and a JSON-string array', () => {
    expect(dittofeedClient.parseUserIds({ value: ['a', ' b ', 'a'] })).toEqual(['a', 'b']);
    expect(dittofeedClient.parseUserIds({ value: '["x","y"]' })).toEqual(['x', 'y']);
  });

  it('parseUserIds drops empty Array rows instead of failing', () => {
    expect(dittofeedClient.parseUserIds({ value: ['a', null, undefined, '', '  ', 'b'] })).toEqual(['a', 'b']);
  });

  it('resolveTimestamp accepts common mapped formats with a 4-digit year and epoch values', () => {
    expect(dittofeedClient.resolveTimestamp({ timestamp: '1769860800000' })).toBe('2026-01-31T12:00:00.000Z');
    expect(dittofeedClient.resolveTimestamp({ timestamp: '1769860800' })).toBe('2026-01-31T12:00:00.000Z');
    expect(dittofeedClient.resolveTimestamp({ timestamp: 'Sat, 31 Jan 2026 12:00:00 GMT' })).toBe('2026-01-31T12:00:00.000Z');
  });

  it('resolveTimestamp reads a date-time without a zone as UTC', () => {
    expect(dittofeedClient.resolveTimestamp({ timestamp: '2026-01-31T12:00' })).toBe('2026-01-31T12:00:00.000Z');
    expect(dittofeedClient.resolveTimestamp({ timestamp: '2026-01-31 12:00:00' })).toBe('2026-01-31T12:00:00.000Z');
  });

  it('parseUserIds rejects a non-array string and objects', () => {
    expect(() => dittofeedClient.parseUserIds({ value: 'x,y' })).toThrow('list of strings');
    expect(() => dittofeedClient.parseUserIds({ value: '{"a":1}' })).toThrow('list of strings');
    expect(() => dittofeedClient.parseUserIds({ value: [{ a: 1 }] })).toThrow('list of strings');
  });

  it('update_manual_segment sends userIds given as a JSON string', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: {} });
    await Reflect.apply(updateManualSegmentAction.run, updateManualSegmentAction, [{ auth: { props }, propsValue: { segmentId: 's1', userIds: '["u1","u2"]' } }]);
    expect(spy.mock.calls[0][0].body).toEqual({ workspaceId: 'ws-1', segmentId: 's1', userIds: ['u1', 'u2'], append: true });
  });

  it('resolveTimestamp rejects non-ISO values', () => {
    expect(() => dittofeedClient.resolveTimestamp({ timestamp: '12' })).toThrow('ISO 8601');
    expect(dittofeedClient.resolveTimestamp({ timestamp: '2026-01-31' })).toBe('2026-01-31T00:00:00.000Z');
    expect(dittofeedClient.resolveTimestamp({ timestamp: '2026-01-31T12:00:00Z' })).toBe('2026-01-31T12:00:00.000Z');
  });

  it('dropdown shows a placeholder without an admin key and sends nothing', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const result = await dropdownOptions({ prop: updateUserSubscriptionAction.props.subscriptionGroupId, auth: { props: { ...props, adminApiKey: undefined } } });
    expect(result).toMatchObject({ disabled: true, options: [] });
    expect(spy).not.toHaveBeenCalled();
  });

  it('dropdown maps items and the manual segment dropdown lists Manual only', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { segments: [
      { id: 's1', name: 'Manual one', definition: { entryNode: { type: 'Manual' } } },
      { id: 's2', name: 'Other', definition: { entryNode: { type: 'Trait' } } },
      { id: 's3', name: 'Flat', type: 'Manual' },
    ] } });
    const result = await dropdownOptions({ prop: updateManualSegmentAction.props.segmentId, auth: { props } });
    expect(result).toEqual({ disabled: false, options: [{ label: 'Manual one', value: 's1' }, { label: 'Flat', value: 's3' }] });
  });

  it('manual segment dropdown keeps a segment whose type the list does not include', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { segments: [
      { id: 's4', name: 'Untyped' },
      { id: 's5', name: 'Computed', type: 'Trait' },
    ] } });
    const result = await dropdownOptions({ prop: updateManualSegmentAction.props.segmentId, auth: { props } });
    expect(result).toEqual({ disabled: false, options: [{ label: 'Untyped', value: 's4' }] });
  });

  it('dropdown shows the error as a placeholder', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status: 500, responseBody: { message: 'boom' } }));
    const result = await dropdownOptions({ prop: updateUserSubscriptionAction.props.subscriptionGroupId, auth: { props } });
    expect(result).toMatchObject({ disabled: true, options: [] });
    expect(String(Reflect.get(Object(result), 'placeholder'))).toContain('boom');
  });
});

describe('pickArray', () => {
  it('accepts an empty list and refuses a body with no list', () => {
    expect(dittofeedClient.pickArray({ body: { segments: [] }, keys: ['segments'] })).toEqual([]);
    expect(dittofeedClient.pickArray({ body: [{ id: 'a' }], keys: ['segments'] })).toEqual([{ id: 'a' }]);
    expect(() => dittofeedClient.pickArray({ body: '<html>', keys: ['segments'] })).toThrow('text instead of JSON');
    expect(() => dittofeedClient.pickArray({ body: { error: 'x' }, keys: ['segments', 'items'] })).toThrow('an object without a list');
    expect(() => dittofeedClient.pickArray({ body: undefined, keys: ['segments'] })).toThrow('an empty response');
  });
});
