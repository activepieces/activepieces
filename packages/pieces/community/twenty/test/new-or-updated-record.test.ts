import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { twentyApi } from '../src/lib/common/api';
import { newOrUpdatedRecordTrigger } from '../src/lib/triggers/new-or-updated-record';
import { updatedRecordTrigger } from '../src/lib/triggers/updated-record';

const START = new Date('2026-01-15T12:00:00.000Z').getTime();
const MINUTE = 60 * 1000;

const values = new Map<string, unknown>();
const context = {
  auth: {},
  propsValue: {
    object: { id: 'o', namePlural: 'companies', nameSingular: 'company' },
    fields: [{ id: 'f', key: 'sector' }],
  },
  store: {
    get: async (key: string) => values.get(key) ?? null,
    put: async (key: string, value: unknown) => values.set(key, value),
    delete: async (key: string) => values.delete(key),
  },
} as never;

const iso = (time: number) => new Date(time).toISOString();
const change = ({ id, field, at }: { id: string; field: string; at: number }) => ({
  id: `${id}-${field}-${at}`,
  recordId: id,
  diff: { [field]: { before: 'A', after: 'B' } },
  workspaceMemberId: 'member',
  createdAt: iso(at),
  updatedAt: iso(at),
});

let created: { id: string; createdAt: string }[] = [];
let changes: ReturnType<typeof change>[] = [];
let timelinePageSize = 100;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  values.clear();
  created = [];
  changes = [];
  timelinePageSize = 100;
  vi.spyOn(twentyApi, 'listAllRecords').mockImplementation(async ({ filter }) => {
    const [since, until] = [...(filter ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    return created.filter(({ createdAt }) => createdAt > since && createdAt <= until);
  });
  vi.spyOn(twentyApi, 'listTimelines').mockImplementation(async ({ since, until }) => {
    const activities = changes
      .filter(({ updatedAt }) => updatedAt > iso(since) && updatedAt <= iso(until))
      .slice(0, timelinePageSize);
    const last = activities[activities.length - 1];
    return { activities, cursor: last ? Date.parse(last.updatedAt) : since };
  });
  vi.spyOn(twentyApi, 'getRecordsByIds').mockImplementation(async ({ recordIds }) =>
    recordIds.map((id) => ({ id }))
  );
  await newOrUpdatedRecordTrigger.onEnable(context);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function pollAt(time: number) {
  vi.setSystemTime(time);
  const items = (await newOrUpdatedRecordTrigger.run(context)) as {
    event: string;
    record: { id: string };
  }[];
  return items.map(({ event, record }) => `${event} ${record.id}`);
}

describe('new or updated record', () => {
  it('fires for new records and for changes to the chosen fields only', async () => {
    created = [{ id: 'new', createdAt: iso(START + 1000) }];
    changes = [
      change({ id: 'old', field: 'sector', at: START + 2000 }),
      change({ id: 'other', field: 'summary', at: START + 3000 }),
    ];

    expect(await pollAt(START + MINUTE)).toEqual(['created new', 'updated old']);
    expect(await pollAt(START + 2 * MINUTE)).toEqual([]);
  });

  it('fires once for a record that is created and then edited', async () => {
    created = [{ id: 'new', createdAt: iso(START + 1000) }];
    changes = [change({ id: 'new', field: 'sector', at: START + 5000 })];

    expect(await pollAt(START + MINUTE)).toEqual(['created new']);
  });

  it('fires again when a new record is edited later', async () => {
    created = [{ id: 'new', createdAt: iso(START + 1000) }];
    expect(await pollAt(START + MINUTE)).toEqual(['created new']);

    changes = [change({ id: 'new', field: 'sector', at: START + MINUTE })];
    expect(await pollAt(START + 2 * MINUTE)).toEqual(['updated new']);
  });

  it('does not skip changes that did not fit in one page', async () => {
    timelinePageSize = 1;
    created = [{ id: 'new', createdAt: iso(START + 9000) }];
    changes = [
      change({ id: 'a', field: 'sector', at: START + 1000 }),
      change({ id: 'b', field: 'sector', at: START + 2000 }),
    ];

    expect(await pollAt(START + MINUTE)).toEqual(['created new', 'updated a']);
    expect(await pollAt(START + 2 * MINUTE)).toEqual(['updated b']);
  });

  it('waits until a record is 30 seconds old', async () => {
    created = [{ id: 'new', createdAt: iso(START + 50 * 1000) }];

    expect(await pollAt(START + MINUTE)).toEqual([]);
    expect(await pollAt(START + 2 * MINUTE)).toEqual(['created new']);
  });
});

describe('updated record', () => {
  it('returns the record with its changes', async () => {
    changes = [change({ id: 'old', field: 'sector', at: START + 2000 })];
    vi.setSystemTime(START + MINUTE);

    expect(await updatedRecordTrigger.run(context)).toEqual([
      {
        record: { id: 'old' },
        changes: { sector: { before: 'A', after: 'B' } },
        workspaceMemberIds: ['member'],
      },
    ]);
  });
});
