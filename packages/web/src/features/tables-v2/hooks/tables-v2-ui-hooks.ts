import {
  TableV2FieldOptionResponse,
  TableV2FieldResponse,
  TableV2SortKey,
} from '@activepieces/shared';
import { createContext, useContext, useMemo } from 'react';
import { createStore, StoreApi, useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { HistoryDirection } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

import { OptionNameChanges, tableV2Filters } from '../lib/table-v2-filters';
import {
  tableV2History,
  HistoryEntry,
  HistoryEntryKind,
} from '../lib/table-v2-history';
import {
  TableV2ViewSettings,
  tableV2ViewSettings,
} from '../lib/table-v2-view-settings';
import { ViewQueryParams } from '../lib/tables-v2-query-keys';

import { tablesV2Hooks } from './tables-v2-hooks';

export function createTableViewStore({
  tableExternalId,
}: {
  tableExternalId: string;
}): StoreApi<TableViewStore> {
  return createStore<TableViewStore>((set, get) => ({
    tableExternalId,
    viewSettings: tableV2ViewSettings.readViewSettings({ tableExternalId }),
    changeViewSettings: (changes) => {
      const settingsBefore = tableV2ViewSettings.pickChangedSettings({
        viewSettings: get().viewSettings,
        changes,
      });
      get().applyViewSettingsWithoutHistoryEntry(changes);
      get().addHistoryEntry({
        entry: {
          kind: HistoryEntryKind.VIEW_SETTINGS,
          settingsBefore,
          settingsAfter: changes,
        },
      });
    },
    applyViewSettingsWithoutHistoryEntry: (changes) => {
      const viewSettings = { ...get().viewSettings, ...changes };
      tableV2ViewSettings.saveViewSettings({ tableExternalId, viewSettings });
      set({ viewSettings });
    },
    applyOptionNameChangesToFilters: (changes) => {
      const { viewSettings, undoEntries, redoEntries } = get();
      get().applyViewSettingsWithoutHistoryEntry({
        filters: tableV2Filters.updateFiltersForOptionNameChanges({
          filters: viewSettings.filters,
          changes,
        }),
      });
      set({
        undoEntries: tableV2History.updateFiltersInEntries({
          entries: undoEntries,
          changes,
        }),
        redoEntries: tableV2History.updateFiltersInEntries({
          entries: redoEntries,
          changes,
        }),
      });
    },
    undoEntries: [],
    redoEntries: [],
    addHistoryEntry: ({ entry, mergesIntoLastEntry = false }) =>
      set({
        undoEntries: tableV2History.addEntry({
          undoEntries: get().undoEntries,
          entry,
          mergesIntoLastEntry,
        }),
        redoEntries: [],
      }),
    removeHistoryEntry: ({ entry }) =>
      set({
        undoEntries: get().undoEntries.filter(
          (candidate) => candidate !== entry,
        ),
        redoEntries: get().redoEntries.filter(
          (candidate) => candidate !== entry,
        ),
      }),
    takeHistoryEntry: (direction) => {
      const { undoEntries, redoEntries } = get();
      switch (direction) {
        case HistoryDirection.UNDO: {
          const entry = undoEntries.at(-1);
          if (entry !== undefined) {
            set({
              undoEntries: undoEntries.slice(0, -1),
              redoEntries: [...redoEntries, entry],
            });
          }
          return entry;
        }
        case HistoryDirection.REDO: {
          const entry = redoEntries.at(-1);
          if (entry !== undefined) {
            set({
              redoEntries: redoEntries.slice(0, -1),
              undoEntries: [...undoEntries, entry],
            });
          }
          return entry;
        }
      }
    },
    shownPopover: null,
    shownFilterFieldExternalId: null,
    fieldToDelete: null,
    optionToDelete: null,
    fieldInsert: null,
    openNewFieldPopover: null,
    openViewPopover: (popover) =>
      set({ shownPopover: popover, shownFilterFieldExternalId: null }),
    openFilter: (fieldExternalId) =>
      set({
        shownPopover: ViewPopover.FILTER,
        shownFilterFieldExternalId: fieldExternalId,
      }),
    closeViewPopover: () =>
      set({ shownPopover: null, shownFilterFieldExternalId: null }),
    setFieldToDelete: (fieldToDelete) => set({ fieldToDelete }),
    setOptionToDelete: (optionToDelete) => set({ optionToDelete }),
    setFieldInsert: (fieldInsert) => set({ fieldInsert }),
    setOpenNewFieldPopover: (openNewFieldPopover) =>
      set({ openNewFieldPopover }),
  }));
}

function useTableViewStore(): StoreApi<TableViewStore> {
  const store = useContext(TableViewStoreContext);
  if (!store) {
    throw new Error('Missing the Table view store in the tree');
  }
  return store;
}

function useTableViewStateContext<T>(
  selector: (state: TableViewStore) => T,
): T {
  return useStore(useTableViewStore(), useShallow(selector));
}

function useTableExternalId(): string {
  return useTableViewStateContext((state) => state.tableExternalId);
}

function useLoadedFields(): TableV2FieldResponse[] {
  const { data: fields } = tablesV2Hooks.useFields({
    tableExternalId: useTableExternalId(),
    refetchOnMount: false,
  });
  return fields ?? NO_FIELDS;
}

function useLoadedFieldExternalIds(): string[] {
  const { data: fieldExternalIds = NO_FIELD_EXTERNAL_IDS } =
    tablesV2Hooks.useFields({
      tableExternalId: useTableExternalId(),
      refetchOnMount: false,
      select: (fields) => fields.map((field) => field.externalId),
    });
  return fieldExternalIds;
}

function useLoadedField(
  fieldExternalId: string,
): TableV2FieldResponse | undefined {
  const { data: field } = tablesV2Hooks.useFields({
    tableExternalId: useTableExternalId(),
    refetchOnMount: false,
    select: (fields) =>
      fields.find((candidate) => candidate.externalId === fieldExternalId),
  });
  return field;
}

function useViewSortAndFilters(): ViewQueryParams {
  const [tableExternalId, storedSort, viewFilters] = useTableViewStateContext(
    (state) => [
      state.tableExternalId,
      state.viewSettings.sort,
      state.viewSettings.filters,
    ],
  );
  const fields = useLoadedFields();
  return {
    tableExternalId,
    sort: tableV2ViewSettings.toValidSort({
      sort: storedSort,
      fieldExternalIds: fields.map((field) => field.externalId),
    }),
    filters: tableV2Filters.toRequestFilters({ filters: viewFilters, fields }),
  };
}

function useHiddenFieldExternalIds() {
  const fieldExternalIds = useLoadedFieldExternalIds();
  const [storedHiddenFieldExternalIds, changeViewSettings] =
    useTableViewStateContext((state) => [
      state.viewSettings.hiddenFieldExternalIds,
      state.changeViewSettings,
    ]);
  const hiddenFieldExternalIds = useMemo(
    () =>
      tableV2ViewSettings.withOneFieldShown({
        hiddenFieldExternalIds: storedHiddenFieldExternalIds,
        fieldExternalIds,
      }),
    [storedHiddenFieldExternalIds, fieldExternalIds],
  );
  return {
    hiddenFieldExternalIds,
    canHideField:
      fieldExternalIds.filter(
        (fieldExternalId) => !hiddenFieldExternalIds.includes(fieldExternalId),
      ).length > 1,
    setHiddenFieldExternalIds: (nextHiddenFieldExternalIds: string[]) => {
      if (
        fieldExternalIds.every((fieldExternalId) =>
          nextHiddenFieldExternalIds.includes(fieldExternalId),
        )
      ) {
        return;
      }
      changeViewSettings({
        hiddenFieldExternalIds: nextHiddenFieldExternalIds,
      });
    },
  };
}

function useSort() {
  const fieldExternalIds = useLoadedFieldExternalIds();
  const [storedSort, changeViewSettings] = useTableViewStateContext((state) => [
    state.viewSettings.sort,
    state.changeViewSettings,
  ]);
  const sort = useMemo(
    () =>
      tableV2ViewSettings.toValidSort({
        sort: storedSort,
        fieldExternalIds,
      }),
    [storedSort, fieldExternalIds],
  );
  return {
    sort,
    setSort: (nextSort: TableV2SortKey[]) =>
      changeViewSettings({ sort: nextSort }),
  };
}

export const TableViewStoreContext =
  createContext<StoreApi<TableViewStore> | null>(null);

export const tablesV2UiHooks = {
  useTableViewStateContext,
  useTableViewStore,
  useTableExternalId,
  useLoadedFields,
  useLoadedField,
  useViewSortAndFilters,
  useHiddenFieldExternalIds,
  useSort,
};

const NO_FIELDS: TableV2FieldResponse[] = [];
const NO_FIELD_EXTERNAL_IDS: string[] = [];

export enum ViewPopover {
  FILTER_PICKER = 'FILTER_PICKER',
  SORT_PICKER = 'SORT_PICKER',
  SORT_LIST = 'SORT_LIST',
  ADD_FILTER = 'ADD_FILTER',
  FILTER = 'FILTER',
  ADVANCED_FILTER = 'ADVANCED_FILTER',
}

type TableViewStore = {
  tableExternalId: string;
  viewSettings: TableV2ViewSettings;
  changeViewSettings: (changes: Partial<TableV2ViewSettings>) => void;
  applyViewSettingsWithoutHistoryEntry: (
    changes: Partial<TableV2ViewSettings>,
  ) => void;
  applyOptionNameChangesToFilters: (changes: OptionNameChanges) => void;
  undoEntries: HistoryEntry[];
  redoEntries: HistoryEntry[];
  addHistoryEntry: (params: {
    entry: HistoryEntry;
    mergesIntoLastEntry?: boolean;
  }) => void;
  removeHistoryEntry: (params: { entry: HistoryEntry }) => void;
  takeHistoryEntry: (direction: HistoryDirection) => HistoryEntry | undefined;
  shownPopover: ViewPopover | null;
  shownFilterFieldExternalId: string | null;
  fieldToDelete: TableV2FieldResponse | null;
  optionToDelete: OptionToDelete | null;
  fieldInsert: FieldInsert | null;
  openNewFieldPopover: NewFieldPopover | null;
  openViewPopover: (popover: ViewPopover) => void;
  openFilter: (fieldExternalId: string) => void;
  closeViewPopover: () => void;
  setFieldToDelete: (field: TableV2FieldResponse | null) => void;
  setOptionToDelete: (optionToDelete: OptionToDelete | null) => void;
  setOpenNewFieldPopover: (popover: NewFieldPopover | null) => void;
  setFieldInsert: (fieldInsert: FieldInsert | null) => void;
};

export enum NewFieldPopoverPlace {
  HEADER = 'HEADER',
  NO_FIELDS_STATE = 'NO_FIELDS_STATE',
}

type NewFieldPopover = {
  place: NewFieldPopoverPlace;
};

type OptionToDelete = {
  fieldExternalId: string;
  option: TableV2FieldOptionResponse;
};

export type FieldInsert = {
  position: number;
};
