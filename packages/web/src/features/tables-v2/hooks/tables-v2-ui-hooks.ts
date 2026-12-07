import {
  TableV2DropdownOption,
  TableV2FieldResponse,
} from '@activepieces/shared';
import { ColumnPinningState } from '@tanstack/react-table';
import { useMemo } from 'react';
import { create } from 'zustand';

import { TableV2ViewFilters } from '../lib/table-v2-filters';
import { tableV2ViewState } from '../lib/table-v2-view-state';

const useUiStore = create<TableV2UiStore>((set) => ({
  openPopover: null,
  openFilterFieldId: null,
  fieldToDelete: null,
  optionToDelete: null,
  fieldInsert: null,
  openNewFieldPopover: null,
  hiddenFieldIdsByTable: {},
  pinnedFieldIdsByTable: {},
  unwrappedFieldIdsByTable: {},
  filtersByTable: {},
  openViewPopover: (openPopover) =>
    set({ openPopover, openFilterFieldId: null }),
  openFilter: (openFilterFieldId) =>
    set({
      openPopover: ViewPopover.FILTER,
      openFilterFieldId,
    }),
  closeViewPopover: () => set({ openPopover: null, openFilterFieldId: null }),
  setFieldToDelete: (fieldToDelete) => set({ fieldToDelete }),
  setOptionToDelete: (optionToDelete) => set({ optionToDelete }),
  setFieldInsert: (fieldInsert) => set({ fieldInsert }),
  setOpenNewFieldPopover: (openNewFieldPopover) => set({ openNewFieldPopover }),
  setHiddenFieldIds: ({ tableExternalId, hiddenFieldIds }) => {
    tableV2ViewState.saveHiddenFieldIds({ tableExternalId, hiddenFieldIds });
    set((state) => ({
      hiddenFieldIdsByTable: {
        ...state.hiddenFieldIdsByTable,
        [tableExternalId]: hiddenFieldIds,
      },
    }));
  },
  setFilters: ({ tableExternalId, filters }) =>
    set((state) => ({
      filtersByTable: { ...state.filtersByTable, [tableExternalId]: filters },
    })),
  setUnwrappedFieldIds: ({ tableExternalId, unwrappedFieldIds }) => {
    tableV2ViewState.saveUnwrappedFieldIds({
      tableExternalId,
      unwrappedFieldIds,
    });
    set((state) => ({
      unwrappedFieldIdsByTable: {
        ...state.unwrappedFieldIdsByTable,
        [tableExternalId]: unwrappedFieldIds,
      },
    }));
  },
  setPinnedFieldIds: ({ tableExternalId, pinnedFieldIds }) => {
    tableV2ViewState.savePinnedFieldIds({ tableExternalId, pinnedFieldIds });
    set((state) => ({
      pinnedFieldIdsByTable: {
        ...state.pinnedFieldIdsByTable,
        [tableExternalId]: pinnedFieldIds,
      },
    }));
  },
}));

function useHiddenFieldIds({
  tableExternalId,
  fields,
}: {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
}) {
  const storedHiddenFieldIds = useUiStore(
    (state) => state.hiddenFieldIdsByTable[tableExternalId],
  );
  const setHiddenFieldIds = useUiStore((state) => state.setHiddenFieldIds);
  const fieldIds = fields.map((field) => field.externalId);
  const fieldIdsKey = fieldIds.join(',');
  const hiddenFieldIds = useMemo(
    () =>
      withOneFieldShown({
        hiddenFieldIds:
          storedHiddenFieldIds ??
          tableV2ViewState.readHiddenFieldIds({ tableExternalId }),
        fieldIds: fieldIdsKey === '' ? [] : fieldIdsKey.split(','),
      }),
    [storedHiddenFieldIds, tableExternalId, fieldIdsKey],
  );
  return {
    hiddenFieldIds,
    canHideField:
      fieldIds.filter((fieldId) => !hiddenFieldIds.includes(fieldId)).length >
      1,
    setHiddenFieldIds: (nextHiddenFieldIds: string[]) => {
      if (fieldIds.every((fieldId) => nextHiddenFieldIds.includes(fieldId))) {
        return;
      }
      setHiddenFieldIds({
        tableExternalId,
        hiddenFieldIds: nextHiddenFieldIds,
      });
    },
  };
}

function withOneFieldShown({
  hiddenFieldIds,
  fieldIds,
}: {
  hiddenFieldIds: string[];
  fieldIds: string[];
}): string[] {
  const isEveryFieldHidden =
    fieldIds.length > 0 &&
    fieldIds.every((fieldId) => hiddenFieldIds.includes(fieldId));
  return isEveryFieldHidden
    ? hiddenFieldIds.filter((fieldId) => fieldId !== fieldIds[0])
    : hiddenFieldIds;
}

function usePinnedFieldIds({ tableExternalId }: { tableExternalId: string }) {
  const storedPinnedFieldIds = useUiStore(
    (state) => state.pinnedFieldIdsByTable[tableExternalId],
  );
  const setPinnedFieldIds = useUiStore((state) => state.setPinnedFieldIds);
  const pinnedFieldIds = useMemo(
    () =>
      storedPinnedFieldIds ??
      tableV2ViewState.readPinnedFieldIds({ tableExternalId }),
    [storedPinnedFieldIds, tableExternalId],
  );
  return {
    pinnedFieldIds,
    setPinnedFieldIds: (pinnedFieldIds: ColumnPinningState) =>
      setPinnedFieldIds({ tableExternalId, pinnedFieldIds }),
  };
}

function useUnwrappedFieldIds({
  tableExternalId,
}: {
  tableExternalId: string;
}) {
  const storedUnwrappedFieldIds = useUiStore(
    (state) => state.unwrappedFieldIdsByTable[tableExternalId],
  );
  const setUnwrappedFieldIds = useUiStore(
    (state) => state.setUnwrappedFieldIds,
  );
  const unwrappedFieldIds = useMemo(
    () =>
      storedUnwrappedFieldIds ??
      tableV2ViewState.readUnwrappedFieldIds({ tableExternalId }),
    [storedUnwrappedFieldIds, tableExternalId],
  );
  return {
    unwrappedFieldIds,
    setFieldWrap: ({
      fieldExternalId,
      wrap,
    }: {
      fieldExternalId: string;
      wrap: boolean;
    }) =>
      setUnwrappedFieldIds({
        tableExternalId,
        unwrappedFieldIds: wrap
          ? unwrappedFieldIds.filter((fieldId) => fieldId !== fieldExternalId)
          : [...unwrappedFieldIds, fieldExternalId],
      }),
  };
}

function useFilters({ tableExternalId }: { tableExternalId: string }) {
  const tableFilters = useUiStore(
    (state) => state.filtersByTable[tableExternalId],
  );
  const setFilters = useUiStore((state) => state.setFilters);
  return {
    filters: tableFilters ?? NO_FILTERS,
    updateFilters: (
      update: (filters: TableV2ViewFilters) => TableV2ViewFilters,
    ) =>
      setFilters({
        tableExternalId,
        filters: update(
          useUiStore.getState().filtersByTable[tableExternalId] ?? NO_FILTERS,
        ),
      }),
  };
}

function useOpenFieldInsert({
  tableExternalId,
}: {
  tableExternalId: string;
}): FieldInsert | null {
  const fieldInsert = useUiStore((state) => state.fieldInsert);
  return fieldInsert?.tableExternalId === tableExternalId ? fieldInsert : null;
}

const NO_FILTERS: TableV2ViewFilters = { simple: [], advanced: null };

export const tablesV2UiHooks = {
  useUiStore,
  useHiddenFieldIds,
  usePinnedFieldIds,
  useUnwrappedFieldIds,
  useFilters,
  useOpenFieldInsert,
};

export enum ViewPopover {
  FILTER_PICKER = 'FILTER_PICKER',
  SORT_PICKER = 'SORT_PICKER',
  SORT_LIST = 'SORT_LIST',
  ADD_FILTER = 'ADD_FILTER',
  FILTER = 'FILTER',
  ADVANCED_FILTER = 'ADVANCED_FILTER',
}

type TableV2UiStore = {
  openPopover: ViewPopover | null;
  openFilterFieldId: string | null;
  fieldToDelete: TableV2FieldResponse | null;
  optionToDelete: OptionToDelete | null;
  fieldInsert: FieldInsert | null;
  openNewFieldPopover: NewFieldPopover | null;
  hiddenFieldIdsByTable: Record<string, string[]>;
  pinnedFieldIdsByTable: Record<string, ColumnPinningState>;
  unwrappedFieldIdsByTable: Record<string, string[]>;
  filtersByTable: Record<string, TableV2ViewFilters>;
  openViewPopover: (popover: ViewPopover) => void;
  openFilter: (fieldExternalId: string) => void;
  closeViewPopover: () => void;
  setFieldToDelete: (field: TableV2FieldResponse | null) => void;
  setOptionToDelete: (optionToDelete: OptionToDelete | null) => void;
  setOpenNewFieldPopover: (popover: NewFieldPopover | null) => void;
  setFieldInsert: (fieldInsert: FieldInsert | null) => void;
  setHiddenFieldIds: (params: {
    tableExternalId: string;
    hiddenFieldIds: string[];
  }) => void;
  setPinnedFieldIds: (params: {
    tableExternalId: string;
    pinnedFieldIds: ColumnPinningState;
  }) => void;
  setFilters: (params: {
    tableExternalId: string;
    filters: TableV2ViewFilters;
  }) => void;
  setUnwrappedFieldIds: (params: {
    tableExternalId: string;
    unwrappedFieldIds: string[];
  }) => void;
};

export enum NewFieldPopoverPlace {
  HEADER = 'HEADER',
  NO_FIELDS_STATE = 'NO_FIELDS_STATE',
}

type NewFieldPopover = {
  tableExternalId: string;
  place: NewFieldPopoverPlace;
};

type OptionToDelete = {
  fieldExternalId: string;
  option: TableV2DropdownOption;
};

export type FieldInsert = {
  tableExternalId: string;
  position: number;
};
