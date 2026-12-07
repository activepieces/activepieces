import type { RowData, Table } from '@tanstack/react-table';
import * as React from 'react';

import { dataGridDom } from '@/components/custom/data-grid/lib/data-grid-dom';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';

function useDataGridGlobalKeyboard<TData extends RowData>({
  tableRef,
  dataGridRef,
}: UseDataGridGlobalKeyboardParams<TData>) {
  React.useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent) {
      const dataGridElement = dataGridRef.current;
      if (!dataGridElement) return;

      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      const { key, ctrlKey, metaKey, shiftKey } = event;
      const isCommandPressed = ctrlKey || metaKey;

      const currentTable = tableRef.current;

      const isInDataGrid = dataGridElement.contains(target);

      const undoRedoKey = key.toLowerCase();
      if (
        currentTable &&
        isCommandPressed &&
        (undoRedoKey === 'z' || undoRedoKey === 'y') &&
        !currentTable.options.readOnly &&
        (currentTable.options.enableUndoRedo ?? true) &&
        !dataGridDom.getIsEditableTarget(target) &&
        !(
          dataGridDom.getIsInPopover(target) &&
          !target.closest('[role="toolbar"]')
        ) &&
        (isInDataGrid || !target.closest('[role="grid"]'))
      ) {
        event.preventDefault();
        const isRedo = undoRedoKey === 'y' || shiftKey;
        if (isRedo) currentTable.redo();
        else currentTable.undo();
        return;
      }

      if (!isInDataGrid) return;

      if (key === 'Escape') {
        const hasSelections =
          tableRef.current?.getHasCellRangeSelection() ||
          tableRef.current?.getHasRowSelection();

        if (hasSelections) {
          event.preventDefault();
          event.stopPropagation();
          tableRef.current?.clearSelection();
        }
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown, true);
    };
  }, [dataGridRef, tableRef]);
}

type UseDataGridGlobalKeyboardParams<TData extends RowData> = {
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
};

export { useDataGridGlobalKeyboard };
