import {
  assignTableAPIs,
  makeStateUpdater,
  setStateSlice,
  type TableFeature,
  type Updater,
} from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  CellPosition,
  NavigationDirection,
} from '@/components/custom/data-grid/lib/data-grid-types';
import type {
  DataGridInstance,
  NavigateOptions,
  TableOptions_DataGridNavigation,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';

const DEFAULT_PAGE_SIZE = 10;
const HORIZONTAL_PAGE_SIZE = 5;

const dataGridNavigationFeature: TableFeature = {
  getInitialState: (initialState) => ({
    focusedHeaderColumnId: null,
    ...initialState,
  }),
  getDefaultTableOptions: (table) => {
    const options: TableOptions_DataGridNavigation = {
      onFocusedHeaderColumnIdChange: makeStateUpdater(
        'focusedHeaderColumnId',
        table,
      ),
    };
    return options;
  },
  constructTableAPIs: (table) => {
    const instance = dataGridFeatureUtils.asDataGrid(table);

    assignTableAPIs('dataGridNavigationFeature', table, {
      table_getNavigationTarget: {
        fn: (
          from: CellPosition,
          direction: NavigationDirection,
          options?: NavigateOptions,
        ) => getNavigationTarget(instance, from, direction, options),
      },
      table_navigate: {
        fn: (direction: NavigationDirection, options?: NavigateOptions) =>
          navigate(instance, direction, options),
      },
      table_getFocusedHeaderColumnId: {
        fn: () => instance.atoms.focusedHeaderColumnId.get(),
      },
      table_setFocusedHeaderColumnId: {
        fn: (updater: Updater<string | null>) =>
          setStateSlice(instance, 'focusedHeaderColumnId', updater),
      },
    });
  },
};

function navigate(
  table: DataGridInstance,
  direction: NavigationDirection,
  options: NavigateOptions = {},
) {
  const ranges = table.atoms.cellSelection.get();
  const activeRange = ranges[ranges.length - 1];
  if (!activeRange) return null;

  if (!options.extend) {
    const target = getNavigationTarget(
      table,
      { rowId: activeRange.anchorRowId, columnId: activeRange.anchorColumnId },
      direction,
      options,
    );
    if (!target) return null;
    table.setFocusedCell(target.rowId, target.columnId);
    table.setEditingCell(null);
    return target;
  }

  const target = getNavigationTarget(
    table,
    { rowId: activeRange.focusRowId, columnId: activeRange.focusColumnId },
    direction,
    options,
  );
  if (!target) return null;
  table.setCellSelection([
    ...ranges.slice(0, -1),
    {
      ...activeRange,
      focusRowId: target.rowId,
      focusColumnId: target.columnId,
    },
  ]);
  return target;
}

function getNavigationTarget(
  table: DataGridInstance,
  from: CellPosition,
  direction: NavigationDirection,
  options: NavigateOptions = {},
): CellPosition | null {
  const rows = table.getRowModel().rows;
  const rowIndex = dataGridSelection.getRowDisplayIndex(table, from.rowId);
  if (rowIndex === -1) return null;

  const columns = dataGridColumnLayout.getColumnsInScreenOrder(table);
  const columnIds = columns.map((column) => column.id);
  const dataColumnIds = columns
    .filter(dataGridColumnLayout.getIsSelectableColumn)
    .map((column) => column.id);
  const firstSelectableColumnId = dataColumnIds[0];
  const lastSelectableColumnId = dataColumnIds[dataColumnIds.length - 1];
  const lastRowIndex = rows.length - 1;
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;

  let nextRowIndex = rowIndex;
  let nextColumnId = from.columnId;

  switch (direction) {
    case 'up':
      nextRowIndex = Math.max(0, rowIndex - 1);
      break;
    case 'down':
      nextRowIndex = Math.min(lastRowIndex, rowIndex + 1);
      break;
    case 'left':
    case 'right': {
      const horizontalIds = options.extend ? dataColumnIds : columnIds;
      const columnIndex = horizontalIds.indexOf(from.columnId);
      const step = direction === 'right' ? 1 : -1;
      const adjacentColumnId = horizontalIds[columnIndex + step];
      if (columnIndex !== -1 && adjacentColumnId) {
        nextColumnId = adjacentColumnId;
      }
      break;
    }
    case 'home':
      nextColumnId = firstSelectableColumnId ?? from.columnId;
      break;
    case 'end':
      nextColumnId = lastSelectableColumnId ?? from.columnId;
      break;
    case 'ctrl+home':
      nextRowIndex = 0;
      nextColumnId = firstSelectableColumnId ?? from.columnId;
      break;
    case 'ctrl+end':
      nextRowIndex = lastRowIndex;
      nextColumnId = lastSelectableColumnId ?? from.columnId;
      break;
    case 'ctrl+up':
      nextRowIndex = 0;
      break;
    case 'ctrl+down':
      nextRowIndex = lastRowIndex;
      break;
    case 'pageup':
      nextRowIndex = Math.max(0, rowIndex - pageSize);
      break;
    case 'pagedown':
      nextRowIndex = Math.min(lastRowIndex, rowIndex + pageSize);
      break;
    case 'pageleft':
    case 'pageright': {
      const columnIndex = dataColumnIds.indexOf(from.columnId);
      if (columnIndex === -1) break;
      const step =
        direction === 'pageright'
          ? HORIZONTAL_PAGE_SIZE
          : -HORIZONTAL_PAGE_SIZE;
      nextColumnId =
        dataColumnIds[
          Math.min(dataColumnIds.length - 1, Math.max(0, columnIndex + step))
        ] ?? from.columnId;
      break;
    }
    case 'tab':
    case 'shift+tab': {
      const dataColumnIdSet = new Set(dataColumnIds);
      const target = dataGridSelection.getTabTargetCell({
        rowIndex,
        columnId: from.columnId,
        columnIds,
        rowCount: rows.length,
        isBackward: direction === 'shift+tab',
        getIsColumnTabbable: (columnId) => dataColumnIdSet.has(columnId),
      });
      if (!target) return null;
      nextRowIndex = target.rowIndex;
      nextColumnId = target.columnId;
      break;
    }
  }

  const nextRow = rows[nextRowIndex];
  if (!nextRow) return null;
  if (nextRow.id === from.rowId && nextColumnId === from.columnId) return null;

  return { rowId: nextRow.id, columnId: nextColumnId };
}

export { dataGridNavigationFeature };
