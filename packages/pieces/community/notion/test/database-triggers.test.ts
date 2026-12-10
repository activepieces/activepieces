import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AppConnectionType } from '@activepieces/pieces-framework';

const query = vi.fn();

vi.mock('@notionhq/client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Client: vi.fn().mockImplementation(function () {
    return { databases: { query } };
  }),
}));

import { newDatabaseItem } from '../src/lib/triggers/new-database-item';
import { updatedDatabaseItem } from '../src/lib/triggers/updated-database-item';

describe('Notion New Database Item', () => {
  beforeEach(() => {
    rows.length = 0;
    query.mockReset();
    query.mockImplementation(fakeQuery);
  });

  it('PIE-1103: runs for every row added to a database that was empty at turn-on', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(minuteIso(1)) });
    const ctx = makeContext();
    await enable({ trigger: newDatabaseItem, ctx });
    vi.useRealTimers();

    addRows({ count: 150, minute: 1 });

    const items = await check({ trigger: newDatabaseItem, ctx });
    expect(ids(items)).toHaveLength(150);
  });

  it('runs once per new row across checks, including rows sharing a minute', async () => {
    addRows({ count: 2, minute: 0 });
    const ctx = makeContext();
    await enable({ trigger: newDatabaseItem, ctx });

    addRows({ count: 2, minute: 0, prefix: 'pt_late' });
    const first = await check({ trigger: newDatabaseItem, ctx });
    addRows({ count: 1, minute: 2, prefix: 'pt_next' });
    const second = await check({ trigger: newDatabaseItem, ctx });

    expect(ids(first)).toEqual(['pt_late_0', 'pt_late_1']);
    expect(ids(second)).toEqual(['pt_next_0']);
  });
});

describe('Notion Updated Database Item', () => {
  beforeEach(() => {
    rows.length = 0;
    query.mockReset();
    query.mockImplementation(fakeQuery);
  });

  it('PIE-1170: runs for a second edit of the same row in the same minute', async () => {
    addRows({ count: 1, minute: 0 });
    const ctx = makeContext();
    await enable({ trigger: updatedDatabaseItem, ctx });

    editRow({ id: 'pt_row_0', minute: 1, status: 'Approved' });
    const first = await check({ trigger: updatedDatabaseItem, ctx });
    editRow({ id: 'pt_row_0', minute: 1, status: 'Paid' });
    const second = await check({ trigger: updatedDatabaseItem, ctx });

    expect(statuses(first)).toEqual(['Approved']);
    expect(statuses(second)).toEqual(['Paid']);
  });

  it.each(Array.from({ length: 10 }, (_, i) => `pt_row_${i}`))(
    'PIE-1008: re-editing %s after a bulk edit runs only that row',
    async (target) => {
      addRows({ count: 10, minute: 0 });
      const ctx = makeContext();
      await enable({ trigger: updatedDatabaseItem, ctx });

      rows.forEach((row) => editRow({ id: row.id, minute: 1, status: 'Bulk' }));
      const bulk = await check({ trigger: updatedDatabaseItem, ctx });
      editRow({ id: target, minute: 4, status: 'Again' });
      const again = await check({ trigger: updatedDatabaseItem, ctx });

      expect(ids(bulk)).toHaveLength(10);
      expect(ids(again)).toEqual([target]);
    }
  );

  it('does not re-run a row whose file links were refreshed by Notion', async () => {
    addRows({ count: 1, minute: 0 });
    const ctx = makeContext();
    await enable({ trigger: updatedDatabaseItem, ctx });

    editRow({ id: 'pt_row_0', minute: 1, status: 'Done' });
    const first = await check({ trigger: updatedDatabaseItem, ctx });
    rows[0].properties['Files'] = fileProperty(
      'https://files.example/new-signed-url'
    );
    const second = await check({ trigger: updatedDatabaseItem, ctx });

    expect(ids(first)).toEqual(['pt_row_0']);
    expect(ids(second)).toEqual([]);
  });
});

describe('Notion database triggers after a big import (PIE-907)', () => {
  beforeEach(() => {
    rows.length = 0;
    query.mockReset();
    query.mockImplementation(fakeQuery);
  });

  it.each([
    ['New Database Item', newDatabaseItem],
    ['Updated Database Item', updatedDatabaseItem],
  ])(
    '%s delivers a 2,500-row backlog over several checks, at most 10 requests each',
    async (_name, trigger) => {
      addRows({ count: 1, minute: 0 });
      const ctx = makeContext();
      await enable({ trigger, ctx });

      addRows({ count: 2500, minute: 1, prefix: 'pt_bulk' });

      const delivered: string[] = [];
      for (let i = 0; i < 6; i++) {
        query.mockClear();
        delivered.push(...ids(await check({ trigger, ctx })));
        expect(query.mock.calls.length).toBeLessThanOrEqual(10);
      }

      expect(delivered).toHaveLength(2500);
      expect(new Set(delivered).size).toBe(2500);
    }
  );
});

async function fakeQuery({
  filter,
  sorts,
  start_cursor,
  page_size,
}: QueryArgs) {
  const field = sorts[0].timestamp;
  const from = filter?.[field]?.on_or_after ?? filter?.[field]?.after;
  const strict = !isNilish(filter?.[field]?.after);
  const matching = rows
    .filter((row) => {
      if (isNilish(from)) {
        return true;
      }
      const diff = Date.parse(row[field]) - Date.parse(from);
      return strict ? diff > 0 : diff >= 0;
    })
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const diff = Date.parse(a.row[field]) - Date.parse(b.row[field]);
      const ordered = diff === 0 ? a.index - b.index : diff;
      return sorts[0].direction === 'ascending' ? ordered : -ordered;
    })
    .map(({ row }) => structuredClone(row));
  const offset = Number(start_cursor ?? 0);
  const size = Math.min(page_size ?? 100, 100);
  const page = matching.slice(offset, offset + size);
  const hasMore = offset + size < matching.length;
  return {
    results: page,
    has_more: hasMore,
    next_cursor: hasMore ? String(offset + size) : null,
  };
}

function minuteIso(minute: number) {
  return new Date(Date.UTC(2026, 11, 9, 10, minute)).toISOString();
}

function addRows({
  count,
  minute,
  prefix = 'pt_row',
}: {
  count: number;
  minute: number;
  prefix?: string;
}) {
  for (let i = 0; i < count; i++) {
    rows.push({
      object: 'page',
      id: `${prefix}_${i}`,
      url: `https://www.notion.so/${prefix}_${i}`,
      created_time: minuteIso(minute),
      last_edited_time: minuteIso(minute),
      properties: {
        Name: { type: 'title', title: [{ plain_text: `${prefix}_${i}` }] },
        Status: { type: 'select', select: { name: 'New' } },
        Files: fileProperty('https://files.example/signed-url'),
      },
    });
  }
}

function editRow({
  id,
  minute,
  status,
}: {
  id: string;
  minute: number;
  status: string;
}) {
  const row = rows.find((r) => r.id === id);
  if (!row) {
    throw new Error(`no row ${id}`);
  }
  row.last_edited_time = minuteIso(minute);
  row.properties['Status'] = { type: 'select', select: { name: status } };
}

function fileProperty(url: string) {
  return {
    type: 'files',
    files: [
      {
        name: 'pt_file.pdf',
        type: 'file',
        file: { url, expiry_time: '2026-12-09T11:00:00.000Z' },
      },
    ],
  };
}

function makeContext() {
  const data = new Map<string, unknown>();
  return {
    auth: {
      type: AppConnectionType.CUSTOM_AUTH,
      props: { accessToken: 'tok' },
    },
    propsValue: { database_id: 'pt_db' },
    store: {
      get: async (key: string) => data.get(key) ?? null,
      put: async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      },
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

async function enable({ trigger, ctx }: TriggerCall) {
  await Reflect.apply(trigger.onEnable, undefined, [ctx]);
}

async function check({ trigger, ctx }: TriggerCall): Promise<unknown[]> {
  return Reflect.apply(trigger.run, undefined, [ctx]);
}

function ids(items: unknown[]): string[] {
  return items.map((item) => String(Reflect.get(Object(item), 'id')));
}

function statuses(items: unknown[]): string[] {
  return items.map((item) =>
    String(
      Reflect.get(
        Object(Reflect.get(Object(item), 'property_values')),
        'Status'
      )
    )
  );
}

function isNilish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

const rows: FakeRow[] = [];

type FakeRow = {
  object: 'page';
  id: string;
  url: string;
  created_time: string;
  last_edited_time: string;
  properties: Record<string, Record<string, unknown>>;
};

type QueryArgs = {
  filter?: Record<string, { on_or_after?: string; after?: string } | undefined>;
  sorts: {
    timestamp: 'created_time' | 'last_edited_time';
    direction: 'ascending' | 'descending';
  }[];
  start_cursor?: string;
  page_size?: number;
};

type TriggerCall = {
  trigger: typeof newDatabaseItem | typeof updatedDatabaseItem;
  ctx: ReturnType<typeof makeContext>;
};
