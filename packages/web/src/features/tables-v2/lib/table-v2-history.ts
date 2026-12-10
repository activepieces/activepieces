import {
  isNil,
  TableV2FieldResponse,
  UpdateTableV2FieldRequest,
} from '@activepieces/shared';

import {
  DataGridHistoryEntry,
  dataGridHistoryEntries,
} from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

import { FieldMove, FieldUpdate } from './table-v2-field-updates';
import { OptionNameChanges, tableV2Filters } from './table-v2-filters';
import { TableV2ViewSettings } from './table-v2-view-settings';

const MAX_UNDO_STEPS = 100;

function addEntry({
  undoEntries,
  entry,
  mergesIntoLastEntry,
}: {
  undoEntries: HistoryEntry[];
  entry: HistoryEntry;
  mergesIntoLastEntry: boolean;
}): HistoryEntry[] {
  const lastEntry = undoEntries.at(-1);
  if (
    !mergesIntoLastEntry ||
    entry.kind !== HistoryEntryKind.RECORDS ||
    lastEntry?.kind !== HistoryEntryKind.RECORDS
  ) {
    return [...undoEntries, entry].slice(-MAX_UNDO_STEPS);
  }
  const gridEntry = dataGridHistoryEntries.mergeEntries({
    earlierEntry: lastEntry.gridEntry,
    laterEntry: entry.gridEntry,
  });
  const earlierEntries = undoEntries.slice(0, -1);
  return dataGridHistoryEntries.isEmptyEntry(gridEntry)
    ? earlierEntries
    : [...earlierEntries, { kind: HistoryEntryKind.RECORDS, gridEntry }];
}

function updateFiltersInEntries({
  entries,
  changes,
}: {
  entries: HistoryEntry[];
  changes: OptionNameChanges;
}): HistoryEntry[] {
  return entries.map((entry) =>
    entry.kind === HistoryEntryKind.VIEW_SETTINGS
      ? {
          ...entry,
          settingsBefore: updateFiltersInViewSettings({
            settings: entry.settingsBefore,
            changes,
          }),
          settingsAfter: updateFiltersInViewSettings({
            settings: entry.settingsAfter,
            changes,
          }),
        }
      : entry,
  );
}

function updateFiltersInViewSettings({
  settings,
  changes,
}: {
  settings: Partial<TableV2ViewSettings>;
  changes: OptionNameChanges;
}): Partial<TableV2ViewSettings> {
  return isNil(settings.filters)
    ? settings
    : {
        ...settings,
        filters: tableV2Filters.updateFiltersForOptionNameChanges({
          filters: settings.filters,
          changes,
        }),
      };
}

export const tableV2History = {
  addEntry,
  updateFiltersInEntries,
  MAX_UNDO_STEPS,
};

export enum HistoryEntryKind {
  RECORDS = 'RECORDS',
  VIEW_SETTINGS = 'VIEW_SETTINGS',
  FIELD_CREATED = 'FIELD_CREATED',
  FIELD_UPDATED = 'FIELD_UPDATED',
  FIELD_DELETED = 'FIELD_DELETED',
  FIELD_MOVED = 'FIELD_MOVED',
}

export type HistoryEntry =
  | { kind: HistoryEntryKind.RECORDS; gridEntry: DataGridHistoryEntry }
  | {
      kind: HistoryEntryKind.VIEW_SETTINGS;
      settingsBefore: Partial<TableV2ViewSettings>;
      settingsAfter: Partial<TableV2ViewSettings>;
    }
  | {
      kind: HistoryEntryKind.FIELD_CREATED;
      createdField: Promise<TableV2FieldResponse | null>;
    }
  | {
      kind: HistoryEntryKind.FIELD_UPDATED;
      fieldUpdate: FieldUpdate;
      undoRequest: UpdateTableV2FieldRequest;
    }
  | { kind: HistoryEntryKind.FIELD_DELETED; field: TableV2FieldResponse }
  | { kind: HistoryEntryKind.FIELD_MOVED; fieldMove: FieldMove };
