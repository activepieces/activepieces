// @vitest-environment jsdom
import {
  TABLE_V2_SORT_LIMITS,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
  TableV2SortOrder,
} from '@activepieces/shared';
import { beforeEach, describe, expect, it } from 'vitest';

import { TableV2ViewFilters } from '@/features/tables-v2/lib/table-v2-filters';
import {
  TableV2ViewSettings,
  tableV2ViewSettings,
} from '@/features/tables-v2/lib/table-v2-view-settings';

describe('tableV2ViewSettings sort', () => {
  beforeEach(() => localStorage.clear());

  it('reads back the saved sort and drops Fields that no longer exist', () => {
    saveSettings({
      sort: [
        { fieldExternalId: 'amount', order: TableV2SortOrder.DESC },
        { fieldExternalId: 'deleted', order: TableV2SortOrder.ASC },
        { fieldExternalId: 'name', order: TableV2SortOrder.ASC },
      ],
    });

    expect(
      tableV2ViewSettings.toValidSort({
        sort: readSettings().sort,
        fieldExternalIds: ['name', 'amount'],
      }),
    ).toEqual([
      { fieldExternalId: 'amount', order: TableV2SortOrder.DESC },
      { fieldExternalId: 'name', order: TableV2SortOrder.ASC },
    ]);
  });

  it('keeps one sort per Field and at most the sort key limit', () => {
    const fieldExternalIds = Array.from(
      { length: TABLE_V2_SORT_LIMITS.maxKeys + 2 },
      (_, index) => `f${index}`,
    );
    saveSettings({
      sort: [
        { fieldExternalId: 'f0', order: TableV2SortOrder.ASC },
        ...fieldExternalIds.map((fieldExternalId) => ({
          fieldExternalId,
          order: TableV2SortOrder.DESC,
        })),
      ],
    });

    const { sort } = readSettings();

    expect(sort).toHaveLength(TABLE_V2_SORT_LIMITS.maxKeys);
    expect(new Set(sort.map((sortKey) => sortKey.fieldExternalId)).size).toBe(
      sort.length,
    );
  });

  it('gives back the same sort that was saved', () => {
    const sort = [
      { fieldExternalId: 'amount', order: TableV2SortOrder.DESC },
      { fieldExternalId: 'name', order: TableV2SortOrder.ASC },
    ];
    saveSettings({ sort });

    expect(readSettings().sort).toEqual(sort);
  });

  it('reads a sort saved in the grid shape as no sort', () => {
    localStorage.setItem(
      findStorageKey(),
      JSON.stringify({ sort: [{ id: 'amount', desc: true }] }),
    );
    expect(readSettings().sort).toEqual([]);
  });

  it('ignores stored settings it cannot read', () => {
    localStorage.setItem(findStorageKey(), '{"broken"');
    expect(readSettings()).toEqual(NO_VIEW_SETTINGS);
  });
});

describe('tableV2ViewSettings filters', () => {
  beforeEach(() => localStorage.clear());

  it('reads back the saved simple and advanced filters', () => {
    const filters: TableV2ViewFilters = {
      simple: [
        {
          fieldExternalId: 'name',
          operator: TableV2FilterOperator.CO,
          value: 'acme',
        },
      ],
      advanced: {
        operator: TableV2FilterGroupOperator.AND,
        items: [
          {
            fieldExternalId: 'amount',
            operator: TableV2FilterOperator.NOT_EXISTS,
            value: null,
          },
          {
            operator: TableV2FilterGroupOperator.OR,
            items: [
              {
                fieldExternalId: 'status',
                operator: TableV2FilterOperator.ANY_OF,
                value: ['open', 'won'],
              },
            ],
          },
        ],
      },
    };
    saveSettings({ filters });

    expect(readSettings().filters).toEqual(filters);
  });

  it('keeps a draft filter whose value is still empty', () => {
    const filters: TableV2ViewFilters = {
      simple: [
        {
          fieldExternalId: 'name',
          operator: TableV2FilterOperator.CO,
          value: null,
        },
      ],
      advanced: null,
    };
    saveSettings({ filters });

    expect(readSettings().filters).toEqual(filters);
  });

  it('gives no filters when nothing is saved or the saved data has another shape', () => {
    expect(readSettings().filters).toEqual({ simple: [], advanced: null });

    localStorage.setItem(
      findStorageKey(),
      JSON.stringify({
        filters: { simple: [{ fieldExternalId: 'a', operator: 'NOPE' }] },
      }),
    );
    expect(readSettings().filters).toEqual({ simple: [], advanced: null });
  });
});

describe('tableV2ViewSettings', () => {
  beforeEach(() => localStorage.clear());

  it('resets only the setting whose saved value is bad', () => {
    localStorage.setItem(
      findStorageKey(),
      JSON.stringify({
        filters: 'not filters',
        hiddenFieldExternalIds: ['notes'],
        pinnedFieldExternalIds: { start: ['name'] },
        fieldWidths: { name: 240 },
      }),
    );

    expect(readSettings()).toEqual({
      ...NO_VIEW_SETTINGS,
      hiddenFieldExternalIds: ['notes'],
      pinnedFieldExternalIds: { start: ['name'], end: [] },
      fieldWidths: { name: 240 },
    });
  });

  it('keeps all settings of a Table under one key', () => {
    saveSettings({ hiddenFieldExternalIds: ['notes'], fieldWidths: { name: 240 } });

    expect(Object.keys(localStorage)).toHaveLength(1);
    expect(readSettings()).toEqual({
      ...NO_VIEW_SETTINGS,
      hiddenFieldExternalIds: ['notes'],
      fieldWidths: { name: 240 },
    });
  });
});

function readSettings(): TableV2ViewSettings {
  return tableV2ViewSettings.readViewSettings({ tableExternalId: 't1' });
}

function saveSettings(changes: Partial<TableV2ViewSettings>): void {
  tableV2ViewSettings.saveViewSettings({
    tableExternalId: 't1',
    viewSettings: { ...NO_VIEW_SETTINGS, ...changes },
  });
}

function findStorageKey(): string {
  saveSettings({});
  const [storageKey] = Object.keys(localStorage);
  return storageKey ?? '';
}

const NO_VIEW_SETTINGS: TableV2ViewSettings = {
  sort: [],
  filters: { simple: [], advanced: null },
  hiddenFieldExternalIds: [],
  pinnedFieldExternalIds: { start: [], end: [] },
  unwrappedFieldExternalIds: [],
  fieldWidths: {},
};
