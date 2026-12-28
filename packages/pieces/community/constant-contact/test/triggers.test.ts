import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ccTransport } from '../src/lib/common/client';
import { ContactPollConfig, contactPolling } from '../src/lib/common/polling';
import { newContactTrigger } from '../src/lib/triggers/new-contact';
import { updatedContactTrigger } from '../src/lib/triggers/updated-contact';
import { contactUnsubscribedTrigger } from '../src/lib/triggers/contact-unsubscribed';

beforeEach(() => stubTransport());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NEW_CONFIG: ContactPollConfig = {
  storeKey: 'k',
  operation: 'check for new contacts',
  afterParam: 'created_after',
  beforeParam: 'created_before',
  timestampField: 'created_at',
  query: {},
};

describe('trigger metadata', () => {
  test('every trigger is READ with aiMetadata, sampleData and outputSchema', () => {
    for (const trigger of [newContactTrigger, updatedContactTrigger, contactUnsubscribedTrigger]) {
      expect(trigger.classification).toBe('READ');
      expect(trigger.aiMetadata?.description).toBeTruthy();
      expect(trigger.sampleData).toBeTruthy();
      expect(trigger.outputSchema?.fields.length).toBeGreaterThan(0);
    }
    expect(updatedContactTrigger.description).toContain('loop');
  });
});

describe('contact polling', () => {
  test('onEnable sets the checkpoint to now and keeps it on republish', async () => {
    const { store, data } = memoryStore({});
    await contactPolling.onEnable({ store, isRepublish: false, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z') });
    expect(data.get('k')).toEqual({ scanned_through: '2026-11-10T10:00:00.000Z', recent: [], enabled_at: '2026-11-10T10:00:00.000Z' });
    await contactPolling.onEnable({ store, isRepublish: true, config: NEW_CONFIG, now: () => Date.parse('2026-11-11T10:00:00Z') });
    expect(data.get('k')).toEqual({ scanned_through: '2026-11-10T10:00:00.000Z', recent: [], enabled_at: '2026-11-10T10:00:00.000Z' });
  });

  test('polls the new window, then rescans the overlap, pages every cursor, emits oldest first and dedupes', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T10:00:00.000Z', recent: ['old|2026-11-10T09:58:00Z'] } } });
    const seen = route({
      routes: {
        'GET /v3/contacts': [
          {
            status: 200,
            body: {
              contacts: [
                { contact_id: 'b', created_at: '2026-11-10T10:03:00Z' },
                { contact_id: 'old', created_at: '2026-11-10T09:58:00Z' },
              ],
              _links: { next: { href: '/v3/contacts?cursor=cGFnZTI=' } },
            },
          },
          { status: 200, body: { contacts: [{ contact_id: 'a', created_at: '2026-11-10T10:01:00Z' }, { contact_id: 'b', created_at: '2026-11-10T10:03:00Z' }] } },
        ],
      },
    });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:05:00Z') });
    expect(items.map((item) => item['contact_id'])).toEqual(['a', 'b']);
    expect(seen[0].query.get('created_after')).toBe('2026-11-10T10:00:00.000Z');
    expect(seen[0].query.get('created_before')).toBe('2026-11-10T10:05:00.000Z');
    expect(seen[0].query.get('limit')).toBe('500');
    expect(seen[1].query.get('cursor')).toBe('cGFnZTI=');
    expect(seen[1].query.get('created_after')).toBe('2026-11-10T10:00:00.000Z');
    expect(seen[2].query.get('created_after')).toBe('2026-11-10T09:55:00.000Z');
    expect(seen[2].query.get('created_before')).toBe('2026-11-10T10:00:00.000Z');
    const state = contactPolling.readState(data.get('k'));
    expect(state?.scanned_through).toBe('2026-11-10T10:05:00.000Z');
    expect(state?.recent).toEqual(expect.arrayContaining(['a|2026-11-10T10:01:00Z', 'b|2026-11-10T10:03:00Z']));

    route({ routes: { 'GET /v3/contacts': { status: 200, body: { contacts: [{ contact_id: 'b', created_at: '2026-11-10T10:03:00Z' }] } } } });
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:06:00Z') })).toEqual([]);
  });

  test('a failed request throws and leaves the checkpoint untouched', async () => {
    const initial = { scanned_through: '2026-11-10T10:00:00.000Z', recent: [] };
    const { store, data } = memoryStore({ initial: { k: initial } });
    route({
      routes: {
        'GET /v3/contacts': [
          { status: 200, body: { contacts: [{ contact_id: 'a', created_at: '2026-11-10T10:01:00Z' }], _links: { next: { href: '/v3/contacts?cursor=eA==' } } } },
          { status: 500, body: [{ error_key: 'server', error_message: 'boom' }] },
        ],
      },
    });
    await expect(contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:05:00Z') })).rejects.toThrow('HTTP 500');
    expect(data.get('k')).toEqual(initial);
    expect(store.put).not.toHaveBeenCalled();
  });

  test('a missing checkpoint starts from now without emitting history', async () => {
    const { store, data } = memoryStore({});
    const seen = route({ routes: {} });
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:05:00Z') })).toEqual([]);
    expect(seen).toHaveLength(0);
    expect(data.get('k')).toEqual({ scanned_through: '2026-11-10T10:05:00.000Z', recent: [], enabled_at: '2026-11-10T10:05:00.000Z' });
  });

  test('unsubscribed trigger filters by status and opt-out date and keys on opt_out_date', async () => {
    const { store } = memoryStore({ initial: { cc_contact_unsubscribed_checkpoint: { scanned_through: '2026-11-10T10:00:00.000Z', recent: [] } } });
    const seen = route({
      routes: { 'GET /v3/contacts': { status: 200, body: { contacts: [{ contact_id: 'a', email_address: { address: 'a@b.co', opt_out_date: '2026-11-10T10:02:00Z' } }] } } },
    });
    const items = await contactUnsubscribedTrigger.run(ctx({ propsValue: {}, store }));
    expect(items).toHaveLength(1);
    expect(seen[0].query.get('status')).toBe('unsubscribed');
    expect(seen[0].query.has('optout_after')).toBe(true);
    expect(seen[0].query.has('optout_before')).toBe(true);
  });

  test('unsubscribed trigger does not refire when only updated_at changes', async () => {
    const { store } = memoryStore({
      initial: { cc_contact_unsubscribed_checkpoint: { scanned_through: '2026-11-10T10:04:00.000Z', recent: ['a|2026-11-10T10:02:00Z'] } },
    });
    route({
      routes: {
        'GET /v3/contacts': {
          status: 200,
          body: { contacts: [{ contact_id: 'a', updated_at: '2026-11-10T10:04:30Z', email_address: { address: 'a@b.co', opt_out_date: '2026-11-10T10:02:00Z' } }] },
        },
      },
    });
    expect(await contactUnsubscribedTrigger.run(ctx({ propsValue: {}, store }))).toEqual([]);
  });

  test('a window above the per-poll cap narrows its end, advances to it, and the next poll returns the rest', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    const early = ['09:10', '09:12', '09:14'].map((time, index) => ({ contact_id: `e${index}`, created_at: `2026-11-10T${time}:00.000Z` }));
    const late = ['09:50', '09:52', '09:54', '09:56'].map((time, index) => ({ contact_id: `l${index}`, created_at: `2026-11-10T${time}:00.000Z` }));
    const seen = windowedContacts({ contacts: [...early, ...late] });
    const first = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z'), maxItems: 4 });
    expect(first.map((item) => item['contact_id'])).toEqual(['e0', 'e1', 'e2']);
    expect(contactPolling.readState(data.get('k'))?.scanned_through).toBe('2026-11-10T09:30:00.000Z');
    expect(seen.some((query) => query.get('created_before') === '2026-11-10T10:00:00.000Z')).toBe(true);
    const second = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:01:00Z'), maxItems: 4 });
    expect(second.map((item) => item['contact_id'])).toEqual(['l0', 'l1', 'l2', 'l3']);
    expect(contactPolling.readState(data.get('k'))?.scanned_through).toBe('2026-11-10T10:01:00.000Z');
  });

  test('more contacts than the cap inside one second are all returned once the window is one second wide', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    windowedContacts({ contacts: Array.from({ length: 5 }, (_, index) => ({ contact_id: `c${index}`, created_at: '2026-11-10T09:00:00.400Z' })) });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z'), maxItems: 4 });
    expect(items.map((item) => item['contact_id']).sort()).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
    expect(Date.parse(contactPolling.readState(data.get('k'))?.scanned_through ?? '')).toBeGreaterThan(Date.parse('2026-11-10T09:00:00.400Z'));
  });

  test('a burst inside the overlap keeps the overlap: the rescan narrows itself, still dedupes, and the checkpoint moves past the burst in one poll', async () => {
    const burst = Array.from({ length: 6 }, (_, index) => ({ contact_id: `o${index}`, created_at: `2026-11-10T08:5${7 + (index % 2)}:00.000Z` }));
    const known = burst.slice(0, 5).map((contact) => `${contact.contact_id}|${contact.created_at}`);
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: known } } });
    const fresh = [{ contact_id: 'n0', created_at: '2026-11-10T09:01:00.000Z' }];
    const seen = windowedContacts({ contacts: [...burst, ...fresh] });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:02:00Z'), maxItems: 4 });
    expect(items.map((item) => item['contact_id'])).toEqual(['o5', 'n0']);
    const state = contactPolling.readState(data.get('k'));
    expect(state?.scanned_through).toBe('2026-11-10T09:02:00.000Z');
    expect(state?.rescan_from).toBeUndefined();
    expect(seen.some((query) => query.get('created_after') === '2026-11-10T08:55:00.000Z')).toBe(true);
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:03:00Z'), maxItems: 4 })).toEqual([]);
  });

  test('a rescan never refires contacts older than the oldest key still stored when the key list is full', async () => {
    const recent = Array.from({ length: 5000 }, (_, index) => `k${index}|2026-11-10T08:58:00.000Z`);
    const { store } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent } } });
    windowedContacts({ contacts: [{ contact_id: 'dropped', created_at: '2026-11-10T08:57:00.000Z' }, { contact_id: 'tie', created_at: '2026-11-10T08:58:00.000Z' }] });
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:01:00Z') })).toEqual([]);
  });

  test('a cap hit in the new window narrows the new window only, never the overlap', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    const late = { contact_id: 'late', created_at: '2026-11-10T08:58:00.000Z' };
    const burst = Array.from({ length: 6 }, (_, index) => ({ contact_id: `b${index}`, created_at: `2026-11-10T09:4${index}:00.000Z` }));
    windowedContacts({ contacts: [late, ...burst] });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z'), maxItems: 4 });
    expect(items.map((item) => item['contact_id'])).toEqual(['late']);
    expect(Date.parse(contactPolling.readState(data.get('k'))?.scanned_through ?? '')).toBeGreaterThan(Date.parse('2026-11-10T09:00:00.000Z'));
  });

  test('a poll that runs out of time keeps the checkpoint and stores a narrower window for the next poll', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    windowedContacts({ contacts: Array.from({ length: 6 }, (_, index) => ({ contact_id: `c${index}`, created_at: `2026-11-10T09:${10 + index}:00.000Z` })) });
    let clock = Date.parse('2026-11-10T10:00:00Z');
    const now = () => {
      clock += 15_000;
      return clock;
    };
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now, maxItems: 4 })).toEqual([]);
    const state = contactPolling.readState(data.get('k'));
    expect(state?.scanned_through).toBe('2026-11-10T09:00:00.000Z');
    expect(state?.window_ms).toBeLessThan(60 * 60 * 1000);
    const next = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:05:00Z'), maxItems: 4 });
    expect(next).toEqual([]);
    expect(Date.parse(contactPolling.readState(data.get('k'))?.scanned_through ?? '')).toBeGreaterThan(Date.parse('2026-11-10T09:00:00.000Z'));
  });

  test('a catch-up poll with a stored window still rescans the 5-minute overlap before the checkpoint', async () => {
    const { store } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [], window_ms: 60_000 } } });
    const seen = windowedContacts({ contacts: [{ contact_id: 'late', created_at: '2026-11-10T08:58:00.000Z' }] });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z'), maxItems: 4 });
    expect(seen[0].get('created_after')).toBe('2026-11-10T09:00:00.000Z');
    expect(seen[1].get('created_after')).toBe('2026-11-10T08:55:00.000Z');
    expect(items.map((item) => item['contact_id'])).toEqual(['late']);
  });

  test('a one-second window that runs out of time on two polls in a row fails with the disable and re-enable message', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [], window_ms: 1000 } } });
    windowedContacts({ contacts: Array.from({ length: 6 }, (_, index) => ({ contact_id: `c${index}`, created_at: '2026-11-10T09:00:00.500Z' })) });
    let wall = Date.parse('2026-11-10T09:30:00Z');
    vi.spyOn(Date, 'now').mockImplementation(() => (wall += 2));
    let clock = Date.parse('2026-11-10T10:00:00Z');
    const now = () => {
      clock += 50_000;
      return clock;
    };
    await expect(contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now, maxItems: 4 })).rejects.toThrow('Disable and re-enable the trigger');
    expect(contactPolling.readState(data.get('k'))?.scanned_through).toBe('2026-11-10T09:00:00.000Z');
  });

  test('a rescan that runs out of time still advances the checkpoint and resumes the overlap on the next poll', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    const contacts = [
      ...Array.from({ length: 6 }, (_, index) => ({ contact_id: `o${index}`, created_at: `2026-11-10T08:5${6 + (index % 3)}:00.000Z` })),
      { contact_id: 'n0', created_at: '2026-11-10T09:10:00.000Z' },
    ];
    const seen = windowedContacts({ contacts });
    let wall = Date.parse('2026-11-10T09:30:00Z');
    vi.spyOn(Date, 'now').mockImplementation(() => (wall += 2));
    let clock = Date.parse('2026-11-10T09:30:00Z');
    const now = () => {
      clock += 15_000;
      return clock;
    };
    const first = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now, maxItems: 100 });
    expect(first.map((item) => item['contact_id'])).toEqual(['n0']);
    expect(data.get('k')).toMatchObject({ scanned_through: '2026-11-10T09:30:15.000Z', rescan_from: '2026-11-10T08:55:00.000Z' });
    vi.mocked(Date.now).mockRestore();
    const second = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:31:00Z'), maxItems: 100 });
    expect(seen[seen.length - 1].get('created_after')).toBe('2026-11-10T08:55:00.000Z');
    expect(second.map((item) => item['contact_id']).sort()).toEqual(['o0', 'o1', 'o2', 'o3', 'o4', 'o5']);
    expect(contactPolling.readState(data.get('k'))?.rescan_from).toBeUndefined();
    expect(await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:32:00Z'), maxItems: 100 })).toEqual([]);
  });

  test('a rescan second holding more than 50000 contacts fails with the disable and re-enable message instead of skipping them', async () => {
    const { store, data } = memoryStore({ initial: { k: { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] } } });
    const burstAt = Date.parse('2026-11-10T08:58:00.000Z');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        const after = Date.parse(url.searchParams.get('created_after') ?? '');
        const before = Date.parse(url.searchParams.get('created_before') ?? '');
        const total = burstAt >= after && burstAt < before ? 50_001 : 0;
        const offset = Number(url.searchParams.get('cursor') ?? '0');
        const page = Array.from({ length: Math.max(0, Math.min(500, total - offset)) }, (_, index) => ({ contact_id: `s${offset + index}`, created_at: '2026-11-10T08:58:00.000Z' }));
        const next = offset + 500 < total ? { _links: { next: { href: `/v3/contacts?limit=500&cursor=${offset + 500}` } } } : {};
        return new Response(JSON.stringify({ contacts: page, ...next }), { status: 200 });
      }),
    );
    await expect(contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T09:01:00Z'), maxItems: 100 })).rejects.toThrow(
      'more than 50000 contacts share the second after',
    );
    expect(contactPolling.readState(data.get('k'))?.scanned_through).toBe('2026-11-10T09:00:00.000Z');
  });

  test('test() falls back from the last hour to the last week when the hour is empty', async () => {
    const { store } = memoryStore({});
    const seen = route({ routes: { 'GET /v3/contacts': [{ status: 200, body: { contacts: [] } }, { status: 200, body: { contacts: [{ contact_id: 'w1', created_at: '2026-11-05T09:00:00Z' }] } }] } });
    const items = await newContactTrigger.test(ctx({ propsValue: {}, store }));
    expect(items.map((item: Record<string, unknown>) => item['contact_id'])).toEqual(['w1']);
    expect(seen).toHaveLength(2);
    const first = Date.parse(seen[0].query.get('created_after') ?? '');
    const second = Date.parse(seen[1].query.get('created_after') ?? '');
    expect(Math.abs(first - second - (7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000))).toBeLessThan(5_000);
  });

  test('test() reads all contacts with no date filter when the last week is empty too', async () => {
    const { store } = memoryStore({});
    const seen = route({ routes: { 'GET /v3/contacts': [{ status: 200, body: { contacts: [] } }, { status: 200, body: { contacts: [] } }, { status: 200, body: { contacts: [{ contact_id: 'old' }] } }] } });
    const items = await newContactTrigger.test(ctx({ propsValue: {}, store }));
    expect(items.map((item: Record<string, unknown>) => item['contact_id'])).toEqual(['old']);
    expect(seen[2].query.has('created_after')).toBe(false);
  });

  test('the first poll after enable does not fire contacts created in the 5 minutes before enable', async () => {
    const { store, data } = memoryStore({});
    await contactPolling.onEnable({ store, isRepublish: false, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:00:00Z') });
    const seen = windowedContacts({
      contacts: [
        { contact_id: 'before', created_at: '2026-11-10T09:58:00.000Z' },
        { contact_id: 'after', created_at: '2026-11-10T10:00:30.000Z' },
      ],
    });
    const items = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:01:00Z') });
    expect(items.map((item) => item['contact_id'])).toEqual(['after']);
    expect(seen[0].get('created_after')).toBe('2026-11-10T10:00:00.000Z');
    const later = await contactPolling.poll({ accessToken: 't', store, config: NEW_CONFIG, now: () => Date.parse('2026-11-10T10:10:00Z') });
    expect(later).toEqual([]);
    expect(contactPolling.readState(data.get('k'))?.enabled_at).toBeUndefined();
  });

  test('test() returns the newest five contacts, newest first, whatever order the page comes in', async () => {
    const { store } = memoryStore({});
    const contacts = Array.from({ length: 8 }, (_, index) => ({ contact_id: `c${index}`, created_at: `2026-11-10T09:0${index}:00Z` }));
    route({ routes: { 'GET /v3/contacts': { status: 200, body: { contacts } } } });
    const items = await newContactTrigger.test(ctx({ propsValue: {}, store }));
    expect(items.map((item: Record<string, unknown>) => item['contact_id'])).toEqual(['c7', 'c6', 'c5', 'c4', 'c3']);
  });

  test('onDisable keeps the checkpoint, so a republish that runs onDisable first does not lose events', async () => {
    const initial = { scanned_through: '2026-11-10T09:00:00.000Z', recent: [] };
    const { store, data } = memoryStore({ initial: { cc_new_contact_checkpoint: initial } });
    await newContactTrigger.onDisable(ctx({ propsValue: {}, store }));
    await newContactTrigger.onEnable({ ...ctx({ propsValue: {}, store }), isRepublish: true });
    expect(data.get('cc_new_contact_checkpoint')).toEqual(initial);
  });

  test('test() reads a sample page and never touches the store', async () => {
    const { store } = memoryStore({});
    const seen = route({ routes: { 'GET /v3/contacts': { status: 200, body: { contacts: [{ contact_id: 'a' }] } } } });
    expect(await updatedContactTrigger.test(ctx({ propsValue: {}, store }))).toEqual([{ contact_id: 'a' }]);
    expect(seen[0].query.get('limit')).toBe('500');
    expect(seen[0].query.has('updated_after')).toBe(true);
    expect(store.put).not.toHaveBeenCalled();
    expect(store.get).not.toHaveBeenCalled();
  });
});



function stubTransport(): void {
  vi.spyOn(ccTransport, 'getDispatcher').mockResolvedValue(undefined);
  vi.spyOn(ccTransport, 'sleep').mockResolvedValue(undefined);
}

function route({ routes }: { routes: Record<string, Reply | Reply[]> }): Seen[] {
  const seen: Seen[] = [];
  const counters = new Map<string, number>();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const key = `${init?.method ?? 'GET'} ${url.pathname}`;
      const headers = new Headers(init?.headers);
      seen.push({
        key,
        url,
        query: url.searchParams,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
        authorization: headers.get('authorization'),
        redirect: init?.redirect,
      });
      const entry = routes[key];
      const index = counters.get(key) ?? 0;
      counters.set(key, index + 1);
      const reply = Array.isArray(entry) ? entry[Math.min(index, entry.length - 1)] : entry;
      if (reply === undefined) {
        return new Response(JSON.stringify([{ error_key: 'test.unexpected', error_message: `unexpected ${key}` }]), { status: 599 });
      }
      if (reply.status === 204) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    }),
  );
  return seen;
}

function ctx({ propsValue, store }: { propsValue: Record<string, unknown>; store?: unknown }) {
  return Object.assign(Object.create(null), {
    auth: { type: 'OAUTH2', access_token: 'test-token' },
    propsValue,
    store,
  });
}

function memoryStore({ initial }: { initial?: Record<string, unknown> }) {
  const data = new Map<string, unknown>(Object.entries(initial ?? {}));
  return {
    data,
    store: {
      put: vi.fn(async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      }),
      get: vi.fn(async (key: string) => data.get(key) ?? null),
      delete: vi.fn(async (key: string) => {
        data.delete(key);
      }),
    },
  };
}


type Reply = { status: number; body?: unknown };

type Seen = {
  key: string;
  url: URL;
  query: URLSearchParams;
  body: unknown;
  authorization: string | null;
  redirect: RequestRedirect | undefined;
};

function windowedContacts({ contacts }: { contacts: { contact_id: string; created_at: string }[] }): URLSearchParams[] {
  const seen: URLSearchParams[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input);
      seen.push(url.searchParams);
      const after = Date.parse(url.searchParams.get('created_after') ?? '');
      const before = Date.parse(url.searchParams.get('created_before') ?? '');
      const offset = Number(url.searchParams.get('cursor') ?? '0');
      const matching = contacts.filter((contact) => Date.parse(contact.created_at) > after && Date.parse(contact.created_at) < before);
      const page = matching.slice(offset, offset + 2);
      const next = offset + 2 < matching.length ? { _links: { next: { href: `/v3/contacts?limit=500&cursor=${offset + 2}` } } } : {};
      return new Response(JSON.stringify({ contacts: page, ...next }), { status: 200 });
    }),
  );
  return seen;
}
