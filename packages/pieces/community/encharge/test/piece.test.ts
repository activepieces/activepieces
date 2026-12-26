import { afterEach, describe, expect, it, vi } from 'vitest';
import { encharge } from '../src';
import { archivePersonAction } from '../src/lib/actions/archive-person';
import { createOrUpdatePersonAction } from '../src/lib/actions/create-or-update-person';
import { findPeopleInSegmentAction } from '../src/lib/actions/find-people-in-segment';
import { getPersonAction } from '../src/lib/actions/get-person';
import { addTagAction, removeTagAction } from '../src/lib/actions/person-tags';
import { recordEventAction } from '../src/lib/actions/record-event';
import { unsubscribePersonAction } from '../src/lib/actions/unsubscribe-person';
import { enchargeAuth } from '../src/lib/auth';
import { enchargeProps } from '../src/lib/common/props';
import { enchargeTriggers } from '../src/lib/triggers/events';
import { API_KEY, call, makeAuth, makeContext, makeStore, stubApi, WRITE_KEY } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const JANE = { id: 'p-1', email: 'jane@example.com', userId: '1042', firstName: 'Jane', leadScore: 7, createdAt: '2026-11-20T19:05:09.375Z' };
const BY_EMAIL = { identifierType: 'email', identifier: ' jane@example.com ' };

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(encharge.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'add_tag_to_person',
      'archive_person',
      'create_or_update_person',
      'find_people_in_segment',
      'get_person',
      'record_event',
      'remove_tag_from_person',
      'unsubscribe_person',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
      expect(typeof action.aiMetadata?.idempotent, action.name).toBe('boolean');
    }
    expect(actions.filter((action) => action.classification === 'DESTRUCTIVE').map((action) => action.name)).toEqual(['archive_person']);
    expect(encharge.actions()['custom_api_call']).toBeDefined();
    const triggers = Object.values(encharge.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      'new_person',
      'person_unsubscribed',
      'tag_added_to_person',
      'tag_removed_from_person',
      'updated_person',
    ]);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toMatchObject({ email: 'jane@example.com', first_name: 'Jane', event_type: expect.any(String) });
    }
  });
});

describe('connection', () => {
  it('checks the API key with one read of the account, sent in the X-Encharge-Token header', async () => {
    const calls = stubApi({ 'GET /accounts/info': { body: { name: 'Acme', accountId: 7 } } });
    expect(await call({ fn: enchargeAuth.validate, ctx: { auth: { apiKey: API_KEY } } })).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'GET', host: 'api.encharge.io', path: '/accounts/info' });
    expect(calls[0].headers['x-encharge-token']).toBe(API_KEY);
  });

  it('refuses a write key field that holds an API key, before calling Encharge', async () => {
    const calls = stubApi({});
    expect(await call({ fn: enchargeAuth.validate, ctx: { auth: { apiKey: API_KEY, writeKey: 'aaa.bbb.ccc' } } })).toMatchObject({
      valid: false,
      error: expect.stringContaining('The Write Key field holds what looks like the API key'),
    });
    expect(calls).toHaveLength(0);
    stubApi({ 'GET /accounts/info': { body: { name: 'Acme' } } });
    expect(await call({ fn: enchargeAuth.validate, ctx: { auth: { apiKey: API_KEY, writeKey: WRITE_KEY } } })).toEqual({ valid: true });
  });

  it('explains a refused key without repeating it', async () => {
    stubApi({ 'GET /accounts/info': { status: 401, body: { error: { message: 'User not logged in: Unauthorized request' } } } });
    const result = await call({ fn: enchargeAuth.validate, ctx: { auth: { apiKey: API_KEY } } });
    expect(result).toMatchObject({ valid: false, error: expect.stringContaining('Encharge did not accept the API key') });
    expect(JSON.stringify(result)).not.toContain(API_KEY);
  });
});

describe('create_or_update_person', () => {
  it('sends one person in a list with only the fields that are filled in, and returns flat snake_case fields', async () => {
    const calls = stubApi({ 'POST /people': { body: { users: [{ ...JANE, company: { name: 'Acme' } }] } } });
    const result = await call({
      fn: createOrUpdatePersonAction.run,
      ctx: makeContext({
        props: {
          email: ' jane@example.com ',
          userId: 1042,
          firstName: 'Jane',
          lastName: ' ',
          fields: { company: 'Acme', leadScore: 7, isCustomer: false, website: '', notice: undefined, signedUpAt: '2026-12-08T10:00:00.000Z' },
        },
      }),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['x-encharge-token']).toBe(API_KEY);
    expect(calls[0].body).toEqual([
      { company: 'Acme', leadScore: 7, isCustomer: false, signedUpAt: '2026-12-08T10:00:00.000Z', firstName: 'Jane', email: 'jane@example.com', userId: '1042' },
    ]);
    expect(result).toEqual({
      id: 'p-1',
      email: 'jane@example.com',
      user_id: '1042',
      first_name: 'Jane',
      lead_score: 7,
      created_at: '2026-11-20T19:05:09.375Z',
      company_name: 'Acme',
      tags_added: '',
    });
  });

  it('adds chosen and new tags in a second call, addressed by the Encharge ID of the saved person', async () => {
    const calls = stubApi({ 'POST /people': { body: { users: [JANE] } }, 'POST /tags': { status: 201 } });
    const result = await call({
      fn: createOrUpdatePersonAction.run,
      ctx: makeContext({ props: { email: 'jane@example.com', tags: ['customer', 'vip'], newTags: 'beta, vip ,' } }),
    });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['POST /people', 'POST /tags']);
    expect(calls[1].body).toEqual({ tag: 'customer,vip,beta', id: 'p-1' });
    expect(result).toMatchObject({ id: 'p-1', tags_added: 'customer, vip, beta' });
  });

  it('refuses a person with neither email nor user ID before calling Encharge', async () => {
    const calls = stubApi({});
    await expect(call({ fn: createOrUpdatePersonAction.run, ctx: makeContext({ props: { firstName: 'Jane' } }) })).rejects.toThrow(
      'Fill in an Email or a User ID'
    );
    expect(calls).toHaveLength(0);
  });

  it('says the person was saved when only the tags fail', async () => {
    stubApi({ 'POST /people': { body: { users: [JANE] } }, 'POST /tags': { status: 422, body: { error: { message: 'Invalid tag' } } } });
    await expect(
      call({ fn: createOrUpdatePersonAction.run, ctx: makeContext({ props: { email: 'jane@example.com', newTags: 'a b' } }) })
    ).rejects.toThrow('The person was saved, but the tags were not added. Encharge refused the request: Invalid tag');
  });

  it('fails clearly when Encharge returns no person', async () => {
    stubApi({ 'POST /people': { body: { users: [null] } } });
    await expect(call({ fn: createOrUpdatePersonAction.run, ctx: makeContext({ props: { userId: '1042' } }) })).rejects.toThrow(
      'Encharge did not save the person'
    );
  });
});

describe('get_person', () => {
  it('looks the person up by the chosen identifier and returns one flat person', async () => {
    const calls = stubApi({ 'GET /people': { body: { users: [JANE] } } });
    const result = await call({ fn: getPersonAction.run, ctx: makeContext({ props: BY_EMAIL }) });
    expect(calls[0].query).toEqual({ 'people[0][email]': 'jane@example.com' });
    expect(result).toEqual({ found: true, id: 'p-1', email: 'jane@example.com', user_id: '1042', first_name: 'Jane', lead_score: 7, created_at: JANE.createdAt });
  });

  it.each([
    ['an empty list', { body: { users: [] } }],
    ['a 404', { status: 404, body: { error: { message: 'Person not found' } } }],
  ])('returns found false instead of failing on %s', async (_, reply) => {
    const calls = stubApi({ 'GET /people': reply });
    expect(await call({ fn: getPersonAction.run, ctx: makeContext({ props: { identifierType: 'userId', identifier: '1042' } }) })).toEqual({ found: false });
    expect(calls[0].query).toEqual({ 'people[0][userId]': '1042' });
  });

  it('refuses an empty identifier before calling Encharge', async () => {
    const calls = stubApi({});
    await expect(call({ fn: getPersonAction.run, ctx: makeContext({ props: { identifierType: 'email', identifier: ' ' } }) })).rejects.toThrow(
      'Say which person'
    );
    expect(calls).toHaveLength(0);
  });
});

describe('archive_person and unsubscribe_person', () => {
  it('archives without force by default', async () => {
    const calls = stubApi({ 'DELETE /people': { status: 204 } });
    const result = await call({ fn: archivePersonAction.run, ctx: makeContext({ props: { ...BY_EMAIL, erase: false } }) });
    expect(calls[0].query).toEqual({ 'people[0][email]': 'jane@example.com' });
    expect(calls[0].body).toBeUndefined();
    expect(result).toEqual({ archived: true, erased: false, found_by: 'email', person: 'jane@example.com' });
  });

  it('erases for good only when the box is ticked', async () => {
    const calls = stubApi({ 'DELETE /people': { status: 204 } });
    const result = await call({ fn: archivePersonAction.run, ctx: makeContext({ props: { identifierType: 'id', identifier: 'p-1', erase: true } }) });
    expect(calls[0].query).toEqual({ 'people[0][id]': 'p-1', force: 'true' });
    expect(result).toMatchObject({ erased: true, found_by: 'id' });
  });

  it('unsubscribes with the identifier in the query', async () => {
    const calls = stubApi({ 'POST /people/unsubscribe': { status: 204 } });
    const result = await call({ fn: unsubscribePersonAction.run, ctx: makeContext({ props: { identifierType: 'userId', identifier: '1042' } }) });
    expect(calls[0].query).toEqual({ userId: '1042' });
    expect(calls[0].body).toBeUndefined();
    expect(result).toEqual({ unsubscribed: true, found_by: 'userId', person: '1042' });
  });
});

describe('tags', () => {
  it('adds chosen and new tags as one comma-separated string', async () => {
    const calls = stubApi({ 'POST /tags': { status: 201 } });
    const result = await call({ fn: addTagAction.run, ctx: makeContext({ props: { ...BY_EMAIL, tags: ['customer'], newTags: 'beta,  early access' } }) });
    expect(calls[0].body).toEqual({ tag: 'customer,beta,early access', email: 'jane@example.com' });
    expect(result).toEqual({ tags: 'customer, beta, early access', found_by: 'email', person: 'jane@example.com' });
  });

  it('removes tags with DELETE and a JSON body', async () => {
    const calls = stubApi({ 'DELETE /tags': { status: 204 } });
    await call({ fn: removeTagAction.run, ctx: makeContext({ props: { identifierType: 'userId', identifier: '1042', tags: ['customer', 'vip'] } }) });
    expect(calls[0].method).toBe('DELETE');
    expect(calls[0].headers['content-type']).toBe('application/json');
    expect(calls[0].body).toEqual({ tag: 'customer,vip', userId: '1042' });
  });

  it('refuses when no tag is chosen', async () => {
    const calls = stubApi({});
    await expect(call({ fn: addTagAction.run, ctx: makeContext({ props: { ...BY_EMAIL, tags: [], newTags: ' , ' } }) })).rejects.toThrow('Choose at least one tag');
    expect(calls).toHaveLength(0);
  });
});

describe('find_people_in_segment', () => {
  it('pages with offset up to the limit and gives every row the same keys', async () => {
    const calls = stubApi({
      'GET /segments/12/people': (request) => ({
        body: {
          people: Array.from({ length: Number(request.query['limit']) }, (_, index) =>
            index === 0 && request.query['offset'] === '0' ? { id: 'first', email: 'first@example.com', plan: 'pro' } : { id: `p-${request.query['offset']}-${index}`, email: null }
          ),
        },
      }),
    });
    const result = await call({ fn: findPeopleInSegmentAction.run, ctx: makeContext({ props: { segmentId: '12', limit: 150, sortField: 'createdAt', order: 'desc' } }) });
    expect(calls.map((item) => item.query)).toEqual([
      { limit: '100', offset: '0', sort: 'createdAt', order: 'desc' },
      { limit: '50', offset: '100', sort: 'createdAt', order: 'desc' },
    ]);
    const rows = Array.isArray(result) ? result : [];
    expect(rows).toHaveLength(150);
    expect(rows.slice(0, 2)).toEqual([
      { id: 'first', email: 'first@example.com', plan: 'pro' },
      { id: 'p-0-1', email: null, plan: null },
    ]);
    expect(rows[149]).toEqual({ id: 'p-100-49', email: null, plan: null });
  });

  it('stops at a short page, and never asks for more than 1000 people', async () => {
    const short = stubApi({ 'GET /segments/12/people': { body: { people: [JANE] } } });
    expect(await call({ fn: findPeopleInSegmentAction.run, ctx: makeContext({ props: { segmentId: 12 } }) })).toHaveLength(1);
    expect(short).toHaveLength(1);
    expect(short[0].query).toEqual({ limit: '100', offset: '0' });

    const full = stubApi({ 'GET /segments/12/people': { body: { people: Array.from({ length: 100 }, (_, index) => ({ id: index })) } } });
    expect(await call({ fn: findPeopleInSegmentAction.run, ctx: makeContext({ props: { segmentId: '12', limit: 5000 } }) })).toHaveLength(1000);
    expect(full).toHaveLength(10);
  });
});

describe('record_event', () => {
  it('sends the event to the ingest host with the write key', async () => {
    const calls = stubApi({ 'POST ingest': { body: {} } });
    const result = await call({
      fn: recordEventAction.run,
      ctx: makeContext({
        writeKey: WRITE_KEY,
        props: { name: 'Purchased', email: 'jane@example.com', userId: '1042', properties: { plan: 'Premium', amount: 49 }, personFields: { firstName: 'Jane', empty: '' } },
      }),
    });
    expect(calls[0]).toMatchObject({ method: 'POST', host: 'ingest.encharge.io' });
    expect(calls[0].headers['x-encharge-token']).toBe(WRITE_KEY);
    expect(calls[0].body).toEqual({
      name: 'Purchased',
      user: { firstName: 'Jane', email: 'jane@example.com', userId: '1042' },
      properties: { plan: 'Premium', amount: 49 },
    });
    expect(result).toEqual({ recorded: true, event_name: 'Purchased', email: 'jane@example.com', user_id: '1042' });
  });

  it('uses the API key when the connection has no write key', async () => {
    const calls = stubApi({ 'POST ingest': { body: {} } });
    expect(await call({ fn: recordEventAction.run, ctx: makeContext({ props: { name: 'Signed Up', userId: '1042' } }) })).toMatchObject({ recorded: true });
    expect(calls[0]).toMatchObject({ method: 'POST', host: 'ingest.encharge.io' });
    expect(calls[0].headers['x-encharge-token']).toBe(API_KEY);
  });

  it('asks for the write key when Encharge refuses the API key for an event', async () => {
    stubApi({ 'POST ingest': { status: 401, body: { error: { message: "Can't find this account." } } } });
    await expect(call({ fn: recordEventAction.run, ctx: makeContext({ props: { name: 'Signed Up', userId: '1042' } }) })).rejects.toThrow(
      'Encharge did not accept the API key for Record Event. Copy the Write Key'
    );
  });

  it('sends the write key and not the API key when both are set, and explains a refused write key', async () => {
    const calls = stubApi({ 'POST ingest': { status: 401, body: { error: 'Invalid write key.' } } });
    const failure = call({ fn: recordEventAction.run, ctx: makeContext({ writeKey: WRITE_KEY, props: { name: 'Signed Up', userId: '1042' } }) });
    await expect(failure).rejects.toThrow('Encharge did not accept the Write Key');
    await expect(failure).rejects.not.toThrow(WRITE_KEY);
    expect(calls[0].headers['x-encharge-token']).toBe(WRITE_KEY);
    expect(calls[0].body).toEqual({ name: 'Signed Up', user: { userId: '1042' } });
  });

  it('refuses an event without a person', async () => {
    const calls = stubApi({});
    await expect(call({ fn: recordEventAction.run, ctx: makeContext({ writeKey: WRITE_KEY, props: { name: 'Signed Up' } }) })).rejects.toThrow(
      'Fill in an Email or a User ID'
    );
    expect(calls).toHaveLength(0);
  });
});

describe('errors from Encharge', () => {
  it.each([
    [{ status: 401, body: { error: { message: "User not logged in: Can't find this token." } } }, 'Encharge did not accept the API key. Copy the API key again'],
    [
      { status: 401, body: { error: { message: 'Token without payload (should be JWT token).', markdown: 'x', errorCode: 10082 } } },
      'the value in the API Key field is not an API key. It may be the Write Key',
    ],
    [{ status: 403, body: {} }, 'Encharge does not allow this key to do that.'],
    [{ status: 402, body: {} }, 'The account may have reached its people limit'],
    [{ status: 404, body: {} }, 'Encharge could not find that'],
    [{ status: 422, body: { error: { message: 'Person does not exist', stack: 'at secret.js:1' } } }, 'Encharge refused the request: Person does not exist'],
    [{ status: 400, body: { message: 'Bad tag' } }, 'Encharge refused the request: Bad tag'],
    [{ status: 429, body: { error: { message: 'Too many requests' } } }, 'Encharge rate limit reached. Try again in a minute.'],
    [{ status: 500, body: 'oops' }, 'Encharge answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /tags': reply });
    const failure = call({ fn: addTagAction.run, ctx: makeContext({ props: { ...BY_EMAIL, tags: ['customer'] } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
    await expect(failure).rejects.not.toThrow('secret.js');
  });
});

describe('dropdowns', () => {
  it('lists segments and tags by name', async () => {
    const calls = stubApi({
      'GET /segments': { body: { segments: [{ id: 12, name: 'Trial users' }, { id: 13 }] } },
      'GET /tags-management': { body: { tags: [{ tag: 'customer', count: 4 }, { tag: 'vip' }] } },
    });
    expect(await call({ fn: enchargeProps.segment().options, ctx: { auth: makeAuth({}) } })).toEqual({
      disabled: false,
      options: [
        { label: 'Trial users', value: '12' },
        { label: '13', value: '13' },
      ],
    });
    expect(await call({ fn: enchargeProps.tags({ description: '' }).options, ctx: { auth: makeAuth({}) } })).toMatchObject({
      options: [
        { label: 'customer', value: 'customer' },
        { label: 'vip', value: 'vip' },
      ],
    });
    expect(calls.every((item) => item.headers['x-encharge-token'] === API_KEY)).toBe(true);
  });

  it('shows a helpful placeholder when there is no connection, nothing to list, or Encharge refuses', async () => {
    expect(await call({ fn: enchargeProps.segment().options, ctx: {} })).toEqual({ options: [], disabled: true, placeholder: 'Please connect your Encharge account first' });
    stubApi({ 'GET /tags-management': { body: { tags: [] } } });
    expect(await call({ fn: enchargeProps.tag({ description: '' }).options, ctx: { auth: makeAuth({}) } })).toEqual({
      options: [],
      disabled: false,
      placeholder: 'No tags found in Encharge yet.',
    });
    stubApi({ 'GET /segments': { status: 401, body: {} } });
    expect(await call({ fn: enchargeProps.segment().options, ctx: { auth: makeAuth({}) } })).toMatchObject({
      options: [],
      disabled: true,
      placeholder: expect.stringContaining('Encharge did not accept the API key'),
    });
  });

  it('turns the person fields of the account into inputs by type, leaving out fixed, read-only and list fields', async () => {
    stubApi({
      'GET /fields': {
        body: {
          items: [
            { name: 'email', title: 'Email', type: 'string', firstClassField: true },
            { name: 'utm_source', type: 'string', firstClassField: false },
            { name: 'company', title: 'Company', type: 'string', tooltip: 'Where they work', firstClassField: true },
            { name: 'leadScore', type: 'number', icon: 'star', readOnly: false, canMapFrom: true, firstClassField: true, array: false },
            { name: 'seats', type: 'integer' },
            { name: 'isCustomer', title: 'Is Customer', type: 'boolean' },
            { name: 'trialEndsAt', title: 'Trial Ends', type: 'string', format: 'date-time' },
            { name: 'createdAt', title: 'Created At', type: 'string', format: 'date-time', readOnly: true },
            { name: 'interests', title: 'Interests', type: 'string', array: true },
          ],
        },
      },
    });
    const inputs = await call({ fn: enchargeProps.personFields().props, ctx: { auth: makeAuth({}) } });
    expect(Object.keys(Object(inputs))).toEqual(['company', 'leadScore', 'utm_source', 'seats', 'isCustomer', 'trialEndsAt']);
    expect(inputs).toMatchObject({
      company: { type: 'SHORT_TEXT', displayName: 'Company', description: 'Where they work', required: false },
      leadScore: { type: 'NUMBER', displayName: 'Lead Score' },
      utm_source: { type: 'SHORT_TEXT', displayName: 'Utm Source' },
      seats: { type: 'NUMBER', displayName: 'Seats' },
      isCustomer: { type: 'STATIC_DROPDOWN', options: { options: [{ label: 'Yes', value: true }, { label: 'No', value: false }] } },
      trialEndsAt: { type: 'DATE_TIME' },
    });
  });

  it('explains in place of the fields when they cannot be loaded', async () => {
    stubApi({ 'GET /fields': { status: 500, body: {} } });
    expect(await call({ fn: enchargeProps.personFields().props, ctx: { auth: makeAuth({}) } })).toMatchObject({
      notice: { type: 'MARKDOWN', description: 'The person fields could not be loaded. Encharge answered with HTTP 500.' },
    });
  });
});

describe('triggers', () => {
  const HOOK = 'https://flows.example.com/hook/1';
  const newPerson = enchargeTriggers.find((item) => item.name === 'new_person');
  const tagAdded = enchargeTriggers.find((item) => item.name === 'tag_added_to_person');
  const tagRemoved = enchargeTriggers.find((item) => item.name === 'tag_removed_from_person');

  it.each([
    ['new_person', 'newUser'],
    ['updated_person', 'updatedUser'],
    ['person_unsubscribed', 'unsubscribedUser'],
  ])('%s subscribes to %s with the flow address and keeps the subscription ID', async (name, eventType) => {
    const calls = stubApi({ 'POST /event-subscriptions': { status: 201, body: { subscription: { id: 8 } } } });
    const store = makeStore();
    await call({ fn: enchargeTriggers.find((item) => item.name === name)?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: HOOK } }) });
    expect(calls).toHaveLength(1);
    expect(calls[0].headers['x-encharge-token']).toBe(API_KEY);
    expect(calls[0].body).toEqual({ eventType, url: HOOK });
    expect(store.data.get('encharge_subscription')).toBe('8');
  });

  it('puts the chosen tag in the event type as it is written in Encharge', async () => {
    const calls = stubApi({ 'POST /event-subscriptions': { status: 201, body: { subscription: { id: 9 } } } });
    await call({ fn: tagAdded?.onEnable, ctx: makeContext({ props: { tag: 'Signed Up' }, extra: { webhookUrl: HOOK } }) });
    await call({ fn: tagRemoved?.onEnable, ctx: makeContext({ props: { tag: 'demo' }, extra: { webhookUrl: HOOK } }) });
    expect(calls.map((item) => item.body)).toEqual([
      { eventType: 'added-tag-Signed Up', url: HOOK },
      { eventType: 'removed-tag-demo', url: HOOK },
    ]);
    await expect(call({ fn: tagAdded?.onEnable, ctx: makeContext({ props: { tag: ' ' }, extra: { webhookUrl: HOOK } }) })).rejects.toThrow('Choose the tag to watch');
    expect(calls).toHaveLength(2);
  });

  it('replaces the old subscription when turned on again, and fails clearly without an ID', async () => {
    const store = makeStore();
    store.data.set('encharge_subscription', '8');
    const calls = stubApi({ 'DELETE /event-subscriptions/8': { status: 204 }, 'POST /event-subscriptions': { status: 201, body: { subscription: { id: 9 } } } });
    await call({ fn: newPerson?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: HOOK } }) });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['DELETE /event-subscriptions/8', 'POST /event-subscriptions']);
    expect(store.data.get('encharge_subscription')).toBe('9');

    stubApi({ 'POST /event-subscriptions': { status: 201, body: {} } });
    await expect(call({ fn: newPerson?.onEnable, ctx: makeContext({ extra: { webhookUrl: HOOK } }) })).rejects.toThrow(
      'Encharge did not return the event subscription'
    );
  });

  it('returns one flat row per person with the event details prefixed', async () => {
    const payload = {
      body: {
        eventType: 'added-tag-customer',
        eventPayload: { tag: 'customer', source: { flowId: 4 } },
        endUserData: [JANE, { id: 'p-2', email: 'sam@example.com' }],
      },
      headers: {},
      queryParams: {},
    };
    expect(await call({ fn: tagAdded?.run, ctx: makeContext({ props: { tag: 'customer' }, extra: { payload } }) })).toEqual([
      {
        id: 'p-1',
        email: 'jane@example.com',
        user_id: '1042',
        first_name: 'Jane',
        lead_score: 7,
        created_at: JANE.createdAt,
        event_type: 'added-tag-customer',
        event_tag: 'customer',
        event_source_flow_id: 4,
      },
      {
        id: 'p-2',
        email: 'sam@example.com',
        user_id: null,
        first_name: null,
        lead_score: null,
        created_at: null,
        event_type: 'added-tag-customer',
        event_tag: 'customer',
        event_source_flow_id: 4,
      },
    ]);
  });

  it('names the event itself when the delivery does not, and ignores a delivery without people', async () => {
    const run = (body: unknown) => call({ fn: newPerson?.run, ctx: makeContext({ extra: { payload: { body, headers: {}, queryParams: {} } } }) });
    expect(await run({ endUserData: [{ id: 'p-2' }] })).toEqual([{ id: 'p-2', event_type: 'newUser' }]);
    expect(await run({ eventPayload: {} })).toEqual([]);
    expect(await run('ping')).toEqual([]);
    expect(await run(undefined)).toEqual([]);
  });

  it('removes the subscription when turned off, also when Encharge no longer has it', async () => {
    const store = makeStore();
    store.data.set('encharge_subscription', '8');
    const calls = stubApi({ 'DELETE /event-subscriptions/8': { status: 204 } });
    await call({ fn: newPerson?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(calls).toHaveLength(1);
    expect(store.data.size).toBe(0);

    store.data.set('encharge_subscription', '9');
    stubApi({ 'DELETE /event-subscriptions/9': { status: 404, body: {} } });
    await call({ fn: newPerson?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(store.data.size).toBe(0);

    const idle = stubApi({});
    await call({ fn: newPerson?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(idle).toHaveLength(0);
  });

  it('keeps the subscription ID when Encharge fails to remove it', async () => {
    const store = makeStore();
    store.data.set('encharge_subscription', '8');
    stubApi({ 'DELETE /event-subscriptions/8': { status: 500, body: {} } });
    await expect(call({ fn: newPerson?.onDisable, ctx: makeContext({ extra: { store } }) })).rejects.toThrow('Encharge answered with HTTP 500.');
    expect(store.data.get('encharge_subscription')).toBe('8');
  });

  it('tests with recent people of the account, or the sample when there are none', async () => {
    const calls = stubApi({ 'GET /people/all': { body: { people: [JANE] } } });
    expect(await call({ fn: tagRemoved?.test, ctx: makeContext({ props: { tag: 'demo' } }) })).toEqual([
      { id: 'p-1', email: 'jane@example.com', user_id: '1042', first_name: 'Jane', lead_score: 7, created_at: JANE.createdAt, event_type: 'removed-tag-demo', event_tag: 'demo' },
    ]);
    expect(calls[0].query).toEqual({ limit: '3' });

    stubApi({ 'GET /people/all': { body: { people: [] } } });
    expect(await call({ fn: newPerson?.test, ctx: makeContext({}) })).toEqual([newPerson?.sampleData]);
  });
});
