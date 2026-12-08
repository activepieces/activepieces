/// <reference types="vitest/globals" />

import { Store } from '@activepieces/pieces-framework';

const gmailFake = vi.hoisted(() => ({
  records: [] as HistoryRecord[],
  currentHistoryId: '1000',
  deletedMessageIds: new Set<string>(),
  internalDates: new Map<string, string>(),
  pageTokens: [] as (string | undefined)[],
}));

vi.mock('@googleapis/gmail', () => ({
  gmail: () => ({
    users: {
      getProfile: async () => ({
        data: { historyId: gmailFake.currentHistoryId },
      }),
      history: {
        list: async ({
          startHistoryId,
          pageToken,
        }: {
          startHistoryId: string;
          pageToken?: string;
        }) => {
          gmailFake.pageTokens.push(pageToken);
          const after = gmailFake.records.filter(
            (record) => Number(record.id) > Number(startHistoryId)
          );
          const offset = pageToken ? Number(pageToken) : 0;
          const page = after.slice(offset, offset + PAGE_SIZE);
          const nextOffset = offset + PAGE_SIZE;
          return {
            data: {
              history: page.length > 0 ? page : undefined,
              historyId: gmailFake.currentHistoryId,
              nextPageToken:
                nextOffset < after.length ? String(nextOffset) : undefined,
            },
          };
        },
      },
      messages: {
        get: async ({ id }: { id: string }) => {
          if (gmailFake.deletedMessageIds.has(id)) {
            throw Object.assign(new Error('Requested entity was not found.'), {
              code: 404,
            });
          }
          return {
            data: {
              id,
              threadId: `t-${id}`,
              internalDate: gmailFake.internalDates.get(id) ?? '1600000000000',
              raw: Buffer.from(
                `Subject: ${id}\r\nFrom: a@example.com\r\nTo: b@example.com\r\n\r\nbody ${id}\r\n`
              ).toString('base64'),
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

import { gmailNewLabeledEmailTrigger } from '../src/lib/triggers/new-labeled-email';

describe('gmailNewLabeledEmailTrigger.run history handling', () => {
  beforeEach(() => {
    gmailFake.records = [];
    gmailFake.currentHistoryId = '1000';
    gmailFake.deletedMessageIds.clear();
    gmailFake.internalDates.clear();
    gmailFake.pageTokens = [];
  });

  it('delivers every one of 150 labelled emails across checks', async () => {
    gmailFake.records = range(150).map((i) =>
      labelAddedRecord({ historyId: 101 + i, messageId: `m${i}` })
    );
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await runUntilCaughtUp(store);

    expect(emitted).toHaveLength(150);
    expect(await store.get('lastHistoryId')).toBe('1000');
  });

  it('follows nextPageToken when the first page has no matching email (PIE-984)', async () => {
    gmailFake.records = [
      ...range(150).map((i) => ({
        id: String(101 + i),
        labelsAdded: [
          { labelIds: ['STARRED'], message: { id: `starred${i}` } },
        ],
      })),
      labelAddedRecord({ historyId: 251, messageId: 'on-page-two' }),
    ];
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(emitted.map(messageIdOf)).toEqual(['on-page-two']);
    expect(gmailFake.pageTokens).toEqual([undefined, '100']);
    expect(await store.get('lastHistoryId')).toBe('1000');
  });

  it('handles at most 20 emails per check and continues from there on the next check (PIE-972)', async () => {
    gmailFake.records = range(25).map((i) =>
      labelAddedRecord({ historyId: 101 + i, messageId: `m${i}` })
    );
    const store = memoryStore({ lastHistoryId: '100' });

    const first = await gmailNewLabeledEmailTrigger.run(makeContext(store));
    expect(first).toHaveLength(20);
    expect(await store.get('lastHistoryId')).toBe('120');

    const second = await gmailNewLabeledEmailTrigger.run(makeContext(store));
    expect(second.map(messageIdOf)).toEqual(range(5).map((i) => `m${20 + i}`));
    expect(await store.get('lastHistoryId')).toBe('1000');
  });

  it('reads messagesAdded even when the same record has labelsAdded (PIE-964)', async () => {
    gmailFake.records = [
      {
        id: '101',
        labelsAdded: [
          { labelIds: [LABEL_ID], message: { id: 'labelled-later' } },
        ],
        messagesAdded: [
          { message: { id: 'arrived-labelled', labelIds: [LABEL_ID] } },
        ],
      },
    ];
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(emitted.map(messageIdOf).sort()).toEqual([
      'arrived-labelled',
      'labelled-later',
    ]);
  });

  it('skips an email deleted forever before the check and still emits the rest (PIE-974)', async () => {
    gmailFake.records = [
      labelAddedRecord({ historyId: 101, messageId: 'deleted' }),
      labelAddedRecord({ historyId: 102, messageId: 'kept' }),
    ];
    gmailFake.deletedMessageIds.add('deleted');
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(emitted.map(messageIdOf)).toEqual(['kept']);
    expect(await store.get('lastHistoryId')).toBe('1000');
  });

  it('sets the result id to the Gmail message id, not the history id (PIE-968)', async () => {
    gmailFake.records = [
      labelAddedRecord({ historyId: 101, messageId: 'msg-abc' }),
    ];
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(emitted.map((item) => (item as { id: string }).id)).toEqual([
      'msg-abc',
    ]);
  });

  it('uses the arrival time as Label Added At for emails that arrived with the label (PIE-977)', async () => {
    gmailFake.records = [
      {
        id: '101',
        messagesAdded: [{ message: { id: 'arrived', labelIds: [LABEL_ID] } }],
      },
    ];
    gmailFake.internalDates.set('arrived', '1761642000000');
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(addedAtOf(emitted[0])).toBe(1761642000000);
  });

  it('keeps the check time as Label Added At for labels added later', async () => {
    gmailFake.records = [
      labelAddedRecord({ historyId: 101, messageId: 'later' }),
    ];
    gmailFake.internalDates.set('later', '1600000000000');
    const store = memoryStore({ lastHistoryId: '100' });
    const before = Date.now();

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(addedAtOf(emitted[0])).toBeGreaterThanOrEqual(before);
  });

  it('ignores labels other than the watched one', async () => {
    gmailFake.records = [
      {
        id: '101',
        labelsAdded: [{ labelIds: ['OTHER'], message: { id: 'other' } }],
      },
      {
        id: '102',
        messagesAdded: [{ message: { id: 'other-new', labelIds: ['OTHER'] } }],
      },
    ];
    const store = memoryStore({ lastHistoryId: '100' });

    const emitted = await gmailNewLabeledEmailTrigger.run(makeContext(store));

    expect(emitted).toEqual([]);
    expect(await store.get('lastHistoryId')).toBe('1000');
  });
});

async function runUntilCaughtUp(store: Store): Promise<unknown[]> {
  const emitted: unknown[] = [];
  for (let check = 0; check < 20; check++) {
    const batch = await gmailNewLabeledEmailTrigger.run(makeContext(store));
    emitted.push(...batch);
    if ((await store.get('lastHistoryId')) === gmailFake.currentHistoryId) {
      return emitted;
    }
  }
  return emitted;
}

function labelAddedRecord({
  historyId,
  messageId,
}: {
  historyId: number;
  messageId: string;
}): HistoryRecord {
  return {
    id: String(historyId),
    labelsAdded: [{ labelIds: [LABEL_ID], message: { id: messageId } }],
  };
}

function messageIdOf(item: unknown): string {
  return (item as { data: { message: { subject: string } } }).data.message
    .subject;
}

function addedAtOf(item: unknown): number {
  return (item as { data: { labelInfo: { addedAt: number } } }).data.labelInfo
    .addedAt;
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function makeContext(
  store: Store
): Parameters<typeof gmailNewLabeledEmailTrigger.run>[0] {
  return {
    auth: {},
    propsValue: { label: { id: LABEL_ID, name: 'Invoices' } },
    store,
    files: { write: vi.fn() },
  } as unknown as Parameters<typeof gmailNewLabeledEmailTrigger.run>[0];
}

function memoryStore(initial: Record<string, unknown>): Store {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    async put<T>(key: string, value: T): Promise<T> {
      data.set(key, value);
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      return (data.get(key) as T) ?? null;
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

const LABEL_ID = 'Label_1';
const PAGE_SIZE = 100;

type HistoryRecord = {
  id: string;
  labelsAdded?: { labelIds: string[]; message: { id: string } }[];
  messagesAdded?: { message: { id: string; labelIds: string[] } }[];
};
