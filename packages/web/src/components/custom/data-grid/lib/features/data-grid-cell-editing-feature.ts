import {
  assignPrototypeAPIs,
  assignTableAPIs,
  type Column,
  makeStateUpdater,
  type RowData,
  setStateSlice,
  type TableFeature,
  type Updater,
} from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type {
  CellPosition,
  EditingCell,
  StartEditingOptions,
  StopEditingOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type {
  DataGridCellInstance,
  DataGridInstance,
  TableOptions_DataGridCellEditing,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';
import { dataGridHistoryEntries } from '@/components/custom/data-grid/lib/features/data-grid-history';

interface EditingDraft extends CellPosition {
  value: unknown;
}

const editingDrafts = new WeakMap<object, EditingDraft>();

const dataGridCellEditingFeature: TableFeature = {
  getInitialState: (initialState) => ({
    editingCell: null,
    ...initialState,
  }),
  getDefaultTableOptions: (table) => {
    const options: TableOptions_DataGridCellEditing = {
      onEditingCellChange: makeStateUpdater('editingCell', table),
    };
    return options;
  },
  constructTableAPIs: (table) => {
    const instance = dataGridFeatureUtils.asDataGrid(table);

    const setEditingCell = (updater: Updater<EditingCell | null>) => {
      const previous = instance.atoms.editingCell.get();
      const next = typeof updater === 'function' ? updater(previous) : updater;
      if (
        previous?.rowId !== next?.rowId ||
        previous?.columnId !== next?.columnId
      ) {
        commitEditingDraft(instance);
        dataGridHistoryEntries.endLastHistoryEntry(instance);
      }
      setStateSlice(instance, 'editingCell', next);
    };

    assignTableAPIs('dataGridCellEditingFeature', table, {
      table_getEditingCell: {
        fn: () => instance.atoms.editingCell.get(),
      },
      table_setEditingCell: { fn: setEditingCell },
      table_stopEditing: {
        fn: (options?: StopEditingOptions) => {
          if (!instance.atoms.editingCell.get()) return;

          setEditingCell(null);

          const direction = options?.moveToNextRow
            ? 'down'
            : options?.direction;
          if (direction) instance.navigate(direction);
        },
      },
      table_getEditingDraft: { fn: () => getEditingDraft(instance) },
      table_setEditingDraft: {
        fn: (value: unknown) => setEditingDraft(instance, value),
      },
      table_discardEditingDraft: {
        fn: () => {
          editingDrafts.delete(instance);
        },
      },
    });
  },
  assignColumnPrototype: (prototype, table) => {
    assignPrototypeAPIs('dataGridCellEditingFeature', prototype, table, {
      column_getCanEdit: { fn: getCanEditColumn },
    });
  },
  assignCellPrototype: (prototype, table) => {
    assignPrototypeAPIs('dataGridCellEditingFeature', prototype, table, {
      cell_getIsEditing: {
        fn: (cell: DataGridCellInstance) => {
          const editingCell = cell.table.atoms.editingCell.get();
          return (
            editingCell?.rowId === cell.row.id &&
            editingCell.columnId === cell.column.id
          );
        },
      },
      cell_startEditing: {
        fn: (cell: DataGridCellInstance, options?: StartEditingOptions) => {
          if (!getCanEditColumn(cell.column)) return;

          const { table } = cell;
          table.setFocusedCell(cell.row.id, cell.column.id);
          const editingCell: EditingCell = {
            rowId: cell.row.id,
            columnId: cell.column.id,
          };
          if (options?.pendingChar)
            editingCell.pendingChar = options.pendingChar;
          table.setEditingCell(editingCell);
        },
      },
    });
  },
};

function getCanEditColumn<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
) {
  return (
    !column.table.options.readOnly &&
    column.columnDef.enableCellEditing !== false &&
    !dataGridColumnLayout.getHasCustomCell(column)
  );
}

function getEditingDraft(table: DataGridInstance) {
  const draft = editingDrafts.get(table);
  const editingCell = table.atoms.editingCell.get();
  if (
    !draft ||
    draft.rowId !== editingCell?.rowId ||
    draft.columnId !== editingCell.columnId
  ) {
    return null;
  }
  return { value: draft.value };
}

function setEditingDraft(table: DataGridInstance, value: unknown) {
  const editingCell = table.atoms.editingCell.get();
  if (!editingCell) return;
  editingDrafts.set(table, {
    rowId: editingCell.rowId,
    columnId: editingCell.columnId,
    value,
  });
}

function commitEditingDraft(table: DataGridInstance) {
  const draft = editingDrafts.get(table);
  if (!draft) return;
  editingDrafts.delete(table);
  const row = table.getCoreRowModel().rowsById[draft.rowId];
  if (!row || Object.is(row.getValue(draft.columnId), draft.value)) return;
  dataGridCellUpdates.updateEditableCells(table, {
    rowId: draft.rowId,
    columnId: draft.columnId,
    value: draft.value,
  });
}

export { dataGridCellEditingFeature };
