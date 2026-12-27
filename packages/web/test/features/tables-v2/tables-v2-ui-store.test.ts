// @vitest-environment jsdom
import { TableV2FilterOperator, TableV2SortOrder } from '@activepieces/shared';
import { beforeEach, describe, expect, it } from 'vitest';

import { HistoryDirection } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';
import { createTableViewStore } from '@/features/tables-v2/hooks/tables-v2-ui-hooks';
import { HistoryEntryKind } from '@/features/tables-v2/lib/table-v2-history';

describe('Tables v2 Table view store view changes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('records each view change as its own undo entry, with the settings before and after', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });
    const { changeViewSettings } = store.getState();

    changeViewSettings({ sort: [AMOUNT_DESC] });
    changeViewSettings({ filters: { simple: [NAME_FILTER], advanced: null } });
    changeViewSettings({ hiddenFieldExternalIds: ['notes'] });

    expect(store.getState().undoEntries).toEqual([
      {
        kind: HistoryEntryKind.VIEW_SETTINGS,
        settingsBefore: { sort: [] },
        settingsAfter: { sort: [AMOUNT_DESC] },
      },
      {
        kind: HistoryEntryKind.VIEW_SETTINGS,
        settingsBefore: { filters: { simple: [], advanced: null } },
        settingsAfter: { filters: { simple: [NAME_FILTER], advanced: null } },
      },
      {
        kind: HistoryEntryKind.VIEW_SETTINGS,
        settingsBefore: { hiddenFieldExternalIds: [] },
        settingsAfter: { hiddenFieldExternalIds: ['notes'] },
      },
    ]);
  });

  it('records quick repeats of the same setting as separate entries', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });
    const { changeViewSettings } = store.getState();

    changeViewSettings({ fieldWidths: { name: 200 } });
    changeViewSettings({ fieldWidths: { name: 240 } });

    expect(store.getState().undoEntries).toHaveLength(2);
  });

  it('a change without an undo entry is saved and adds no entry', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });

    store
      .getState()
      .applyViewSettingsWithoutHistoryEntry({ hiddenFieldExternalIds: ['notes'] });

    expect(store.getState().undoEntries).toHaveLength(0);
    expect(
      createTableViewStore({ tableExternalId: 't1' }).getState().viewSettings
        .hiddenFieldExternalIds,
    ).toEqual(['notes']);
  });

  it('taking an entry for undo moves it to the redo entries, and taking it for redo moves it back', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });
    store.getState().changeViewSettings({ sort: [AMOUNT_DESC] });
    const [entry] = store.getState().undoEntries;

    expect(store.getState().takeHistoryEntry(HistoryDirection.UNDO)).toBe(entry);
    expect(store.getState().undoEntries).toEqual([]);
    expect(store.getState().redoEntries).toEqual([entry]);

    expect(store.getState().takeHistoryEntry(HistoryDirection.REDO)).toBe(entry);
    expect(store.getState().undoEntries).toEqual([entry]);
    expect(store.getState().redoEntries).toEqual([]);
  });

  it('gives no entry when there is nothing to undo or redo', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });

    expect(
      store.getState().takeHistoryEntry(HistoryDirection.UNDO),
    ).toBeUndefined();
    expect(
      store.getState().takeHistoryEntry(HistoryDirection.REDO),
    ).toBeUndefined();
  });

  it('a new view change clears the redo entries', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });
    store.getState().changeViewSettings({ sort: [AMOUNT_DESC] });
    store.getState().takeHistoryEntry(HistoryDirection.UNDO);

    store.getState().changeViewSettings({ hiddenFieldExternalIds: ['notes'] });

    expect(store.getState().redoEntries).toHaveLength(0);
  });

  it('each Table page gets its own store and undo entries', () => {
    const first = createTableViewStore({ tableExternalId: 't1' });
    first.getState().changeViewSettings({ sort: [AMOUNT_DESC] });

    const second = createTableViewStore({ tableExternalId: 't2' });

    expect(second.getState().undoEntries).toHaveLength(0);
    expect(second.getState().viewSettings.sort).toEqual([]);
  });

  it('an option rename or delete rewrites the filters in the view and in the undo and redo entries', () => {
    const store = createTableViewStore({ tableExternalId: 't1' });
    const { changeViewSettings } = store.getState();
    changeViewSettings({ filters: { simple: [statusFilter(['Todo'])], advanced: null } });
    changeViewSettings({ filters: { simple: [statusFilter(['Done'])], advanced: null } });
    store.getState().takeHistoryEntry(HistoryDirection.UNDO);

    store.getState().applyOptionNameChangesToFilters({
      fieldExternalId: 'status',
      renamedOptionNames: new Map([['Todo', 'Open']]),
      deletedOptionNames: new Set(['Done']),
    });

    const { viewSettings, undoEntries, redoEntries } = store.getState();
    expect(viewSettings.filters.simple).toEqual([]);
    expect(undoEntries[0]).toMatchObject({
      settingsAfter: { filters: { simple: [statusFilter(['Open'])] } },
    });
    expect(redoEntries[0]).toMatchObject({
      settingsBefore: { filters: { simple: [statusFilter(['Open'])] } },
      settingsAfter: { filters: { simple: [] } },
    });
  });
});

const AMOUNT_DESC = {
  fieldExternalId: 'amount',
  order: TableV2SortOrder.DESC,
};

function statusFilter(names: string[]) {
  return {
    fieldExternalId: 'status',
    operator: TableV2FilterOperator.ANY_OF,
    value: names,
  };
}

const NAME_FILTER = {
  fieldExternalId: 'name',
  operator: TableV2FilterOperator.CO,
  value: 'acme',
};
