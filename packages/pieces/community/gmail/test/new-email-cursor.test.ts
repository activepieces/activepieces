/// <reference types="vitest/globals" />

const vendor = vi.hoisted(() => ({
  messages: [] as VendorMessage[],
  clock: 0,
  getCostMs: 0,
  rateLimitOnce: new Set<string>(),
}));

vi.mock('@googleapis/gmail', () => ({
  gmail: () => ({
    users: {
      messages: {
        list: async ({
          q,
          maxResults,
          pageToken,
        }: {
          q: string;
          maxResults?: number;
          pageToken?: string;
        }) => {
          const after = /after:(\d+)/.exec(q);
          const afterMs = after ? Number(after[1]) * 1000 : 0;
          const visible = vendor.messages
            .filter(
              (message) =>
                message.visibleAt <= vendor.clock &&
                (message.receivedAt ?? message.internalDate) > afterMs
            )
            .sort((a, b) => b.internalDate - a.internalDate);
          const size = maxResults ?? 100;
          const offset = pageToken ? Number(pageToken) : 0;
          const page = visible.slice(offset, offset + size);
          const next = offset + size;
          return {
            data: {
              messages:
                page.length > 0
                  ? page.map(({ id }) => ({ id, threadId: `t-${id}` }))
                  : undefined,
              nextPageToken: next < visible.length ? String(next) : undefined,
            },
          };
        },
        get: async ({ id }: { id: string }) => {
          if (vendor.rateLimitOnce.delete(id)) {
            throw Object.assign(new Error('User Rate Limit Exceeded'), {
              status: 403,
            });
          }
          vendor.clock += vendor.getCostMs;
          const message = vendor.messages.find(
            (candidate) => candidate.id === id
          );
          return {
            data: {
              id,
              threadId: `t-${id}`,
              internalDate: String(message?.internalDate),
              raw: rawEmail(id),
            },
          };
        },
      },
      threads: {
        get: async ({ id }: { id: string }) => ({ data: { id, messages: [] } }),
      },
    },
  }),
}));

vi.mock('../src/lib/auth', () => ({
  gmailAuth: {},
  createGoogleClient: vi.fn().mockResolvedValue({}),
}));

import { gmailNewEmailTrigger } from '../src/lib/triggers/new-email';
import { gmailNewAttachmentTrigger } from '../src/lib/triggers/new-attachment';

describe.each([
  { name: 'New Email', trigger: gmailNewEmailTrigger },
  { name: 'New Attachment', trigger: gmailNewAttachmentTrigger },
])('$name cursor', ({ trigger }) => {
  beforeEach(() => {
    vendor.messages = [];
    vendor.clock = START;
    vendor.getCostMs = 0;
    vendor.rateLimitOnce.clear();
    vi.spyOn(Date, 'now').mockImplementation(() => vendor.clock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('delivers all 25 emails that arrive between two checks, not just the newest 20 (PIE-987)', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    range(25).forEach((i) => arrive({ id: `m${i}` }));

    const delivered = await checkUntilQuiet({ trigger, store });

    expect(delivered.sort()).toEqual(
      range(25)
        .map((i) => `m${i}`)
        .sort()
    );
  });

  it('keeps each check inside the time limit when every email is slow, and delivers the rest later (PIE-982)', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    range(15).forEach((i) => arrive({ id: `heavy${i}` }));
    vendor.getCostMs = 5_000;

    const durations: number[] = [];
    const delivered: string[] = [];
    for (let check = 0; check < 10 && delivered.length < 15; check++) {
      vendor.clock += 60_000;
      const startedAt = vendor.clock;
      delivered.push(...(await check_({ trigger, store })));
      durations.push(vendor.clock - startedAt);
    }

    expect(Math.max(...durations)).toBeLessThan(TRIGGER_LIMIT_MS);
    expect(delivered.sort()).toEqual(
      range(15)
        .map((i) => `heavy${i}`)
        .sort()
    );
  });

  it('delivers an email Gmail makes visible after a newer one was already handled (PIE-1125)', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    arrive({ id: 'held-back', visibleAfterMs: 90_000 });
    arrive({ id: 'newer' });

    vendor.clock += 60_000;
    const first = await check_({ trigger, store });
    vendor.clock += 60_000;
    const second = await check_({ trigger, store });

    expect(first).toEqual(['newer']);
    expect(second).toEqual(['held-back']);
  });

  it('delivers the second of two same-millisecond emails after a rate limit cut the check (PIE-1125)', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    vendor.clock += 1_000;
    vendor.messages.push({
      id: 'twin-b',
      internalDate: vendor.clock,
      visibleAt: vendor.clock,
    });
    vendor.messages.push({
      id: 'twin-a',
      internalDate: vendor.clock,
      visibleAt: vendor.clock,
    });
    vendor.rateLimitOnce.add('twin-b');

    vendor.clock += 60_000;
    const first = await check_({ trigger, store });
    vendor.clock += 60_000;
    const second = await check_({ trigger, store });

    expect(first).toEqual(['twin-a']);
    expect(second).toEqual(['twin-b']);
  });

  it('never delivers the same email twice across checks', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    arrive({ id: 'one' });
    const first = await checkUntilQuiet({ trigger, store });
    arrive({ id: 'two' });
    const second = await checkUntilQuiet({ trigger, store });

    expect([...first, ...second]).toEqual(['one', 'two']);
  });

  it('keeps the stored state under the 512 KB store limit after a huge burst', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    range(6000).forEach((i) => {
      vendor.clock += 50;
      vendor.messages.push({
        id: `bulk${i}`,
        internalDate: vendor.clock,
        visibleAt: vendor.clock,
      });
    });

    vendor.clock += 60_000;
    const first = await check_({ trigger, store });
    const stored = JSON.stringify(await store.get('recentMessages'));
    vendor.clock += 60_000;
    const second = await check_({ trigger, store });

    expect(first).toHaveLength(6000);
    expect(Buffer.byteLength(stored)).toBeLessThan(STORE_VALUE_MAX_SIZE);
    expect(JSON.parse(stored).seen.length).toBeLessThanOrEqual(5000);
    expect(second).toEqual([]);
  });

  it('still delivers a delayed email inside the lookback after a burst larger than the saved-id cap', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    range(6000).forEach((i) => {
      vendor.clock += 50;
      vendor.messages.push({
        id: `bulk${i}`,
        internalDate: vendor.clock,
        visibleAt: vendor.clock,
      });
    });
    vendor.messages.push({
      id: 'delayed',
      internalDate: vendor.clock - 60_000,
      visibleAt: vendor.clock + 90_000,
    });

    vendor.clock += 60_000;
    const first = await check_({ trigger, store });
    vendor.clock += 60_000;
    const second = await check_({ trigger, store });

    expect(first).toHaveLength(6000);
    expect(second).toEqual(['delayed']);
  });

  it('does not get stuck on many old-dated emails received after the cursor, such as a mailbox import', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    range(30).forEach((i) => {
      vendor.clock += 100;
      vendor.messages.push({
        id: `imported${i}`,
        internalDate: START - 86_400_000,
        receivedAt: vendor.clock,
        visibleAt: vendor.clock,
      });
    });
    arrive({ id: 'fresh' });
    vendor.getCostMs = 5_000;

    const durations: number[] = [];
    const delivered: string[] = [];
    for (let check = 0; check < 8; check++) {
      vendor.clock += 60_000;
      const startedAt = vendor.clock;
      delivered.push(...(await check_({ trigger, store })));
      durations.push(vendor.clock - startedAt);
    }

    expect(Math.max(...durations)).toBeLessThan(TRIGGER_LIMIT_MS);
    expect(delivered).toEqual(['fresh']);
  });

  it.each(['lastPoll', 'recentMessages'])(
    'delivers a batch exactly once when saving %s fails',
    async (failingKey) => {
      const store = memoryStore();
      await enable({ trigger, store });
      arrive({ id: 'one' });
      const failing = failOncePutting({ store, key: failingKey });

      vendor.clock += 60_000;
      const first = await check_({ trigger, store: failing }).catch(() => []);
      vendor.clock += 60_000;
      const retried = await check_({ trigger, store: failing });

      expect([...first, ...retried]).toEqual(['one']);
    }
  );

  it.each(['lastPoll', 'recentMessages'])(
    'delivers a batch of only late emails exactly once when saving %s fails',
    async (failingKey) => {
      const store = memoryStore();
      await enable({ trigger, store });
      arrive({ id: 'newer' });
      vendor.clock += 60_000;
      expect(await check_({ trigger, store })).toEqual(['newer']);
      vendor.messages.push({
        id: 'late',
        internalDate: vendor.messages[0].internalDate - 500,
        visibleAt: vendor.clock,
      });
      const failing = failOncePutting({ store, key: failingKey });

      vendor.clock += 60_000;
      const first = await check_({ trigger, store: failing }).catch(() => []);
      vendor.clock += 60_000;
      const retried = await check_({ trigger, store: failing });

      expect([...first, ...retried]).toEqual(['late']);
    }
  );

  it('starts from the new enable time after the flow is turned off and on again', async () => {
    const store = memoryStore();
    await enable({ trigger, store });
    arrive({ id: 'before-off' });
    vendor.clock += 60_000;
    expect(await check_({ trigger, store })).toEqual(['before-off']);
    arrive({ id: 'while-off' });
    vendor.clock += 60_000;
    await enable({ trigger, store });
    arrive({ id: 'after-on' });

    const delivered = await checkUntilQuiet({ trigger, store });

    expect(delivered).toEqual(['after-on']);
  });

  it('returns the samples fetched before a rate limit when testing the trigger', async () => {
    arrive({ id: 'first' });
    arrive({ id: 'second' });
    vendor.rateLimitOnce.add('second');

    const events = await trigger.test(contextFor({ store: memoryStore() }));

    expect([...new Set(events.map(messageIdOf))]).toEqual(['first']);
  });

  it('does not re-deliver older emails for a flow published before this change', async () => {
    arrive({ id: 'already-delivered' });
    const store = memoryStore();
    await store.put('lastPoll', vendor.messages[0].internalDate);
    arrive({ id: 'fresh' });

    const delivered = await checkUntilQuiet({ trigger, store });

    expect(delivered).toEqual(['fresh']);
  });
});

async function enable({
  trigger,
  store,
}: {
  trigger: AnyTrigger;
  store: Store;
}): Promise<void> {
  await trigger.onEnable(contextFor({ store }));
}

async function check_({
  trigger,
  store,
}: {
  trigger: AnyTrigger;
  store: Store;
}): Promise<string[]> {
  const events = await trigger.run(contextFor({ store }));
  return [...new Set(events.map(messageIdOf))];
}

async function checkUntilQuiet({
  trigger,
  store,
}: {
  trigger: AnyTrigger;
  store: Store;
}): Promise<string[]> {
  const delivered: string[] = [];
  for (let check = 0; check < 10; check++) {
    vendor.clock += 60_000;
    const batch = await check_({ trigger, store });
    if (batch.length === 0) {
      return delivered;
    }
    delivered.push(...batch);
  }
  return delivered;
}

function arrive({
  id,
  visibleAfterMs = 0,
}: {
  id: string;
  visibleAfterMs?: number;
}): void {
  vendor.clock += 1_000;
  vendor.messages.push({
    id,
    internalDate: vendor.clock,
    visibleAt: vendor.clock + visibleAfterMs,
  });
}

function messageIdOf(event: unknown): string {
  return (event as { message: { id: string } }).message.id;
}

function rawEmail(id: string): string {
  return Buffer.from(
    [
      'From: a@example.com',
      'To: me@example.com',
      `Subject: ${id}`,
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b"',
      '',
      '--b',
      'Content-Type: text/plain',
      '',
      `body ${id}`,
      '--b',
      `Content-Type: text/plain; name="${id}.txt"`,
      `Content-Disposition: attachment; filename="${id}.txt"`,
      '',
      `file ${id}`,
      '--b--',
      '',
    ].join('\r\n')
  ).toString('base64');
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function contextFor({ store }: { store: Store }) {
  return {
    auth: {},
    propsValue: {},
    store,
    files: { write: async () => 'https://files.test/x' },
    isRepublish: false,
  } as unknown as Parameters<AnyTrigger['run']>[0];
}

function failOncePutting({ store, key }: { store: Store; key: string }): Store {
  let failed = false;
  return {
    ...store,
    put: async <T>(putKey: string, value: T): Promise<T> => {
      if (putKey === key && !failed) {
        failed = true;
        throw new Error(`store write failed for ${key}`);
      }
      return store.put(putKey, value);
    },
  };
}

function memoryStore(): Store {
  const data = new Map<string, string>();
  return {
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, JSON.stringify(value));
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      const value = data.get(key);
      return value === undefined ? null : (JSON.parse(value) as T);
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

const START = Date.parse('2026-11-01T10:00:00.000Z');
const TRIGGER_LIMIT_MS = 60_000;
const STORE_VALUE_MAX_SIZE = 512 * 1024;

type Store = import('@activepieces/pieces-framework').Store;
type AnyTrigger = typeof gmailNewEmailTrigger;
type VendorMessage = {
  id: string;
  internalDate: number;
  visibleAt: number;
  receivedAt?: number;
};
