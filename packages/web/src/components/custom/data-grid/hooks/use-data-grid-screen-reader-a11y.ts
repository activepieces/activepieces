import type { RowData, Table } from '@tanstack/react-table';
import * as React from 'react';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import {
  dataGridScreenReaderA11y,
  type DataGridMessages,
} from '@/components/custom/data-grid/lib/data-grid-screen-reader-a11y';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';

function useDataGridScreenReaderA11y<TData extends RowData>({
  table,
  tableRef,
  editSessionRef,
  messagesRef,
}: UseDataGridScreenReaderA11yParams<TData>) {
  const {
    sorting: sortingAtom,
    rowSelection: rowSelectionAtom,
    editingCell: editingCellAtom,
  } = table.atoms;

  React.useEffect(() => {
    function onEditingCellChange() {
      const editingCell = editingCellAtom.get();
      const editSession = editSessionRef.current;
      if (
        editSession?.rowId === editingCell?.rowId &&
        editSession?.columnId === editingCell?.columnId
      ) {
        return;
      }

      const editingColumn = editingCell
        ? tableRef.current?.getColumn(editingCell.columnId)
        : undefined;
      editSessionRef.current =
        editingCell && editingColumn
          ? { rowId: editingCell.rowId, columnId: editingCell.columnId }
          : null;
      if (
        !editSession?.previousValue ||
        dataGridScreenReaderA11y.getIsSameCellValue(
          editSession.previousValue.value,
          editSession.newValue,
        )
      ) {
        return;
      }

      const column = tableRef.current?.getColumn(editSession.columnId);
      dataGridScreenReaderA11y.announce(
        messagesRef.current.cellsEdited(
          1,
          column ? dataGridColumnLayout.getColumnLabel(column) : null,
        ),
      );
    }

    onEditingCellChange();
    const subscription = editingCellAtom.subscribe(onEditingCellChange);
    return () => subscription.unsubscribe();
  }, [editingCellAtom, messagesRef, editSessionRef, tableRef]);

  React.useEffect(() => {
    let prevSortingKey = dataGridScreenReaderA11y.getSortingKey(
      sortingAtom.get(),
    );

    const subscription = sortingAtom.subscribe(() => {
      const sorting = sortingAtom.get();
      const sortingKey = dataGridScreenReaderA11y.getSortingKey(sorting);
      if (sortingKey === prevSortingKey) return;
      prevSortingKey = sortingKey;

      const currentTable = tableRef.current;
      if (!currentTable) return;
      dataGridScreenReaderA11y.announce(
        messagesRef.current.sorted(
          sorting.map(({ id, desc }) => {
            const column = currentTable.getColumn(id);
            return {
              label: column ? dataGridColumnLayout.getColumnLabel(column) : id,
              desc,
            };
          }),
        ),
      );
    });

    return () => subscription.unsubscribe();
  }, [sortingAtom, messagesRef, tableRef]);

  React.useEffect(() => {
    let prevRowSelection = rowSelectionAtom.get();

    const subscription = rowSelectionAtom.subscribe(() => {
      const rowSelection = rowSelectionAtom.get();
      const prev = prevRowSelection;
      prevRowSelection = rowSelection;

      const currentTable = tableRef.current;
      if (!currentTable || rowSelection === prev) return;

      let selectedCount = 0;
      let changedCount = 0;
      let changedRowId: string | null = null;
      for (const rowId in rowSelection) {
        if (rowSelection[rowId]) selectedCount++;
        if (!!rowSelection[rowId] !== !!prev[rowId]) {
          changedCount++;
          changedRowId = rowId;
        }
      }
      for (const rowId in prev) {
        if (prev[rowId] && !(rowId in rowSelection)) {
          changedCount++;
          changedRowId = rowId;
        }
      }

      const displayIndex =
        changedRowId === null
          ? -1
          : dataGridSelection.getRowDisplayIndex(currentTable, changedRowId);
      const message = dataGridScreenReaderA11y.getRowSelectionMessage(
        messagesRef.current,
        {
          selectedCount,
          isAllSelected: currentTable.getIsAllRowsSelected(),
          changedCount,
          changedRowNumber: displayIndex === -1 ? null : displayIndex + 1,
          isChangedRowSelected:
            changedRowId !== null && !!rowSelection[changedRowId],
        },
      );
      if (message) dataGridScreenReaderA11y.announce(message);
    });

    return () => subscription.unsubscribe();
  }, [rowSelectionAtom, messagesRef, tableRef]);
}

type UseDataGridScreenReaderA11yParams<TData extends RowData> = {
  table: Table<DataGridFeatures, TData>;
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  editSessionRef: React.RefObject<EditSession | null>;
  messagesRef: React.RefObject<DataGridMessages>;
};

interface EditSession {
  rowId: string;
  columnId: string;
  previousValue?: { value: unknown };
  newValue?: unknown;
}

export { useDataGridScreenReaderA11y, type EditSession };
