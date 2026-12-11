import {
  PopulatedFlow,
  Table,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { ListItem } from '@/features/automations/lib/types';
import { automationsUtils } from '@/features/automations/lib/utils';

function flowItem({
  id,
  name,
  folderId,
  updated,
  ownerId = null,
}: {
  id: string;
  name: string;
  folderId: string | null;
  updated: string;
  ownerId?: string | null;
}): ListItem {
  return automationsUtils.flowToItem({
    id,
    folderId,
    updated,
    ownerId,
    version: { displayName: name },
  } as unknown as PopulatedFlow);
}

const items: ListItem[] = [
  flowItem({
    id: 'a',
    name: 'Beta',
    folderId: 'f1',
    updated: '2026-01-01',
    ownerId: 'u1',
  }),
  flowItem({
    id: 'b',
    name: 'alpha',
    folderId: null,
    updated: '2026-03-01',
    ownerId: 'u2',
  }),
  flowItem({ id: 'c', name: 'Gamma', folderId: 'f2', updated: '2026-02-01' }),
];

describe('automationsUtils.filterItems', () => {
  const run = (
    view: Parameters<typeof automationsUtils.filterItems>[0]['view'],
    ownerFilter: string[] = [],
    pinned: string[] = [],
  ) =>
    automationsUtils
      .filterItems({ items, view, pinnedIds: new Set(pinned), ownerFilter })
      .map((item) => item.id);

  it('keeps everything in the all view', () => {
    expect(run({ type: 'all' })).toEqual(['a', 'b', 'c']);
  });

  it('keeps items without a folder in the no-folder view', () => {
    expect(run({ type: 'none' })).toEqual(['b']);
  });

  it('keeps one folder', () => {
    expect(run({ type: 'folder', folderId: 'f2' })).toEqual(['c']);
  });

  it('keeps favourites across folders', () => {
    expect(run({ type: 'favorites' }, [], ['c', 'a'])).toEqual(['a', 'c']);
  });

  it('applies the owner filter', () => {
    expect(run({ type: 'all' }, ['u2'])).toEqual(['b']);
  });

  it('drops tables when filtering by owner, since tables have none', () => {
    const table = automationsUtils.tableToItem({
      id: 't',
      name: 'Leads',
      folderId: null,
      updated: '2026-01-01',
    } as unknown as Table);
    expect(
      automationsUtils.filterItems({
        items: [table],
        view: { type: 'all' },
        pinnedIds: new Set(),
        ownerFilter: ['u1'],
      }),
    ).toEqual([]);
  });
});

describe('automationsUtils.isMadeByAssistant', () => {
  it('reads the madeByAssistant flag from the metadata', () => {
    const made = automationsUtils.flowToItem({
      id: 'm',
      folderId: null,
      updated: '2026-01-01',
      metadata: { madeByAssistant: true },
      version: { displayName: 'Made' },
    } as unknown as PopulatedFlow);
    expect(automationsUtils.isMadeByAssistant(made)).toBe(true);
    expect(automationsUtils.isMadeByAssistant(items[0])).toBe(false);
  });
});

describe('automationsUtils.sortItems', () => {
  const names = (sort: 'default' | 'name-asc' | 'name-desc') =>
    automationsUtils.sortItems({ items, sort }).map((item) => item.name);

  it('puts the most recently updated first by default', () => {
    expect(names('default')).toEqual(['alpha', 'Gamma', 'Beta']);
  });

  it('sorts by name ignoring case', () => {
    expect(names('name-asc')).toEqual(['alpha', 'Beta', 'Gamma']);
    expect(names('name-desc')).toEqual(['Gamma', 'Beta', 'alpha']);
  });

  it('cycles the name sort', () => {
    expect(automationsUtils.nextSort('default')).toBe('name-asc');
    expect(automationsUtils.nextSort('name-asc')).toBe('name-desc');
    expect(automationsUtils.nextSort('name-desc')).toBe('default');
  });
});

describe('folder view params', () => {
  it('round-trips every view through the URL value', () => {
    const views = [
      { type: 'all' as const },
      { type: 'favorites' as const },
      { type: 'none' as const },
      { type: 'folder' as const, folderId: 'f1' },
    ];
    for (const view of views) {
      const param = automationsUtils.folderViewToParam(view);
      expect(automationsUtils.parseFolderView(param)).toEqual(view);
    }
  });

  it('asks the server for the folder only when one is chosen', () => {
    expect(automationsUtils.serverFolderId({ type: 'all' })).toBeUndefined();
    expect(
      automationsUtils.serverFolderId({ type: 'favorites' }),
    ).toBeUndefined();
    expect(automationsUtils.serverFolderId({ type: 'none' })).toBe(
      UncategorizedFolderId,
    );
    expect(
      automationsUtils.serverFolderId({ type: 'folder', folderId: 'f1' }),
    ).toBe('f1');
  });

  it('paginates', () => {
    expect(
      automationsUtils.paginate({
        items: [1, 2, 3, 4, 5],
        page: 1,
        pageSize: 2,
      }),
    ).toEqual([3, 4]);
  });
});
