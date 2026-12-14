/// <reference types="vitest/globals" />

import { Store } from '@activepieces/pieces-framework';

const labelsListMock = vi.fn();

vi.mock('@googleapis/gmail', () => ({
  gmail: () => ({
    users: {
      labels: { list: labelsListMock },
    },
  }),
}));

vi.mock('../src/lib/auth', () => ({
  gmailAuth: {},
  createGoogleClient: vi.fn().mockResolvedValue({}),
}));

import { gmailNewLabelTrigger } from '../src/lib/triggers/new-label';

describe('gmailNewLabelTrigger.run', () => {
  beforeEach(() => {
    labelsListMock.mockReset();
    labelsListMock.mockResolvedValue({ data: { labels: EXISTING_LABELS } });
  });

  it('emits nothing for existing labels when a check runs after the disable hook removed the saved list', async () => {
    const store = memoryStore();
    const context = makeContext(store);

    await gmailNewLabelTrigger.onEnable(context);
    expect(await gmailNewLabelTrigger.run(context)).toEqual([]);

    await gmailNewLabelTrigger.onDisable(context);

    expect(await gmailNewLabelTrigger.run(context)).toEqual([]);
    expect(JSON.parse(String(await store.get('labels')))).toEqual(EXISTING_LABELS.map((label) => label.id));
  });

  it('emits a label created after the saved list', async () => {
    const store = memoryStore();
    const context = makeContext(store);
    await gmailNewLabelTrigger.onEnable(context);

    const created = { id: 'Label_3', name: 'Suppliers', type: 'user' };
    labelsListMock.mockResolvedValue({ data: { labels: [...EXISTING_LABELS, created] } });

    expect(await gmailNewLabelTrigger.run(context)).toEqual([created]);
  });
});

function makeContext(store: Store): Parameters<typeof gmailNewLabelTrigger.run>[0] {
  return {
    auth: {},
    propsValue: {},
    store,
    isRepublish: false,
  } as unknown as Parameters<typeof gmailNewLabelTrigger.run>[0];
}

function memoryStore(): Store {
  const data = new Map<string, unknown>();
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

const EXISTING_LABELS = [
  { id: 'INBOX', name: 'INBOX', type: 'system' },
  { id: 'SPAM', name: 'SPAM', type: 'system' },
  { id: 'SENT', name: 'SENT', type: 'system' },
  { id: 'Label_1', name: 'Invoices', type: 'user' },
  { id: 'Label_2', name: 'Customers', type: 'user' },
];
