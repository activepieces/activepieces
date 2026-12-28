import { describe, expect, it } from 'vitest';

import {
  AllItemsEntry,
  allItemsEntries,
} from '@/features/all-items/lib/all-items-entries';

import { DAY_1, DAY_2, DAY_3, allItemsFixtures } from './all-items-fixtures';

const { flowEntry, tableEntry, project } = allItemsFixtures;

describe('allItemsEntries', () => {
  it('sorts by the chosen field', () => {
    const older = flowEntry({
      id: 'a',
      name: 'Beta',
      created: DAY_1,
      updated: DAY_3,
    });
    const newer = flowEntry({
      id: 'b',
      name: 'Alpha',
      created: DAY_2,
      updated: DAY_2,
    });
    const ids = (sort: 'updated' | 'created' | 'name') =>
      allItemsEntries
        .arrange({ entries: [older, newer], sort, rank: notPinned })
        .map(allItemsEntries.id);

    expect(ids('updated')).toEqual(['a', 'b']);
    expect(ids('created')).toEqual(['b', 'a']);
    expect(ids('name')).toEqual(['b', 'a']);
  });

  it('puts favorites first in pin order and sorts the rest', () => {
    const entries = ['d', 'c', 'b', 'a'].map((id) => flowEntry({ id }));
    const pins = ['c', 'a'];
    const rank = (entry: AllItemsEntry) => {
      const index = pins.indexOf(allItemsEntries.id(entry));
      return index === -1 ? Number.POSITIVE_INFINITY : index;
    };

    expect(
      allItemsEntries
        .arrange({ entries, sort: 'name', rank })
        .map(allItemsEntries.id),
    ).toEqual(['c', 'a', 'b', 'd']);
  });

  it('groups entries by project in project order', () => {
    const entries = [
      flowEntry({ id: 'a', projectId: 'p2' }),
      tableEntry({ id: 'b', projectId: 'p1' }),
      flowEntry({ id: 'c', projectId: 'p2' }),
    ];
    const groups = allItemsEntries.groupByProject({
      entries,
      projects: [project('p1'), project('p2'), project('p3')],
    });

    expect(
      groups.map((group) => [
        group.project.id,
        group.entries.map(allItemsEntries.id),
      ]),
    ).toEqual([
      ['p1', ['b']],
      ['p2', ['a', 'c']],
    ]);
  });

  it('opens each item in its own project', () => {
    expect(allItemsEntries.path(flowEntry({ id: 'f1', projectId: 'p1' }))).toBe(
      '/projects/p1/flows/f1',
    );
    expect(
      allItemsEntries.path(tableEntry({ id: 't1', projectId: 'p2' })),
    ).toBe('/projects/p2/tables/t1');
  });

  it('finds a shared project only when every entry is in the same one', () => {
    const inP1 = flowEntry({ id: 'a', projectId: 'p1' });
    const alsoInP1 = tableEntry({ id: 'b', projectId: 'p1' });
    const inP2 = flowEntry({ id: 'c', projectId: 'p2' });

    expect(allItemsEntries.sharedProjectId([inP1, alsoInP1])).toBe('p1');
    expect(allItemsEntries.sharedProjectId([inP1, inP2])).toBeNull();
  });
});

function notPinned(): number {
  return Number.POSITIVE_INFINITY;
}
