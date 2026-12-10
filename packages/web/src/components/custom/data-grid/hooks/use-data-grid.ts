import type {
  CellSelectionState,
  RowData,
  Table,
  TableOptions,
} from '@tanstack/react-table';
import type { Virtualizer, VirtualizerOptions } from '@tanstack/react-virtual';
import { t } from 'i18next';
import * as React from 'react';
import { toast } from 'sonner';

import { useDataGridDragScroll } from '@/components/custom/data-grid/hooks/use-data-grid-drag-scroll';
import {
  useDataGridFocus,
  useDataGridFocusEffects,
} from '@/components/custom/data-grid/hooks/use-data-grid-focus';
import { useDataGridGlobalKeyboard } from '@/components/custom/data-grid/hooks/use-data-grid-global-keyboard';
import { useDataGridHeaderKeyboard } from '@/components/custom/data-grid/hooks/use-data-grid-header-keyboard';
import { useDataGridKeyboard } from '@/components/custom/data-grid/hooks/use-data-grid-keyboard';
import { useDataGridPointer } from '@/components/custom/data-grid/hooks/use-data-grid-pointer';
import {
  type EditSession,
  useDataGridScreenReaderA11y,
} from '@/components/custom/data-grid/hooks/use-data-grid-screen-reader-a11y';
import { useDataGridTable } from '@/components/custom/data-grid/hooks/use-data-grid-table';
import { useValueAsRef } from '@/components/custom/data-grid/hooks/use-value-as-ref';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridScreenReaderA11y } from '@/components/custom/data-grid/lib/data-grid-screen-reader-a11y';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  CellPosition,
  CreateRowDetails,
} from '@/components/custom/data-grid/lib/data-grid-types';

const OVERSCAN = 6;
const MAX_FRAMES_TO_WAIT_FOR_ROW = 10;
const ROWS_END_REACHED_DISTANCE = 50;

function useDataGrid<TData extends RowData>({
  data: dataProp,
  columns,
  onRowsEndReached,
  ...props
}: UseDataGridProps<TData>) {
  const [pendingEdit, setPendingEdit] = React.useState<{
    from: readonly TData[];
    to: TData[];
  } | null>(null);
  if (pendingEdit && pendingEdit.from !== dataProp) setPendingEdit(null);
  const dataPropRef = useValueAsRef(dataProp);
  const data = pendingEdit?.from === dataProp ? pendingEdit.to : dataProp;
  const dataGridRef = React.useRef<HTMLDivElement>(null);
  const tableRef = React.useRef<Table<DataGridFeatures, TData>>(null);
  const rowVirtualizerRef =
    React.useRef<Virtualizer<HTMLDivElement, Element>>(null);
  const columnVirtualizerRef =
    React.useRef<Virtualizer<HTMLDivElement, Element>>(null);
  const headerRef = React.useRef<HTMLDivElement>(null);
  const rowMapRef = React.useRef<Map<number, HTMLDivElement>>(new Map());
  const footerRef = React.useRef<HTMLDivElement>(null);
  const lastFocusedCellRef = React.useRef<CellPosition | null>(null);
  const pendingFocusRef = React.useRef<{
    cell: CellPosition;
    shouldScroll: boolean;
  } | null>(null);
  const messagesRef = useValueAsRef(
    dataGridScreenReaderA11y.defaultDataGridMessages,
  );
  const editSessionRef = React.useRef<EditSession | null>(null);
  const propsRef = useValueAsRef(props);

  const getCellSelection = React.useCallback(
    (): CellSelectionState => tableRef.current?.atoms.cellSelection.get() ?? [],
    [],
  );

  const getFocusedCell = React.useCallback(
    () => dataGridSelection.getFocusedCellPosition(getCellSelection()),
    [getCellSelection],
  );

  const getColumnIds = React.useCallback(
    () =>
      (tableRef.current
        ? dataGridColumnLayout.getColumnsInScreenOrder(tableRef.current)
        : []
      ).map((column) => column.id),
    [],
  );

  const getIsSelectableColumnId = React.useCallback(
    (columnId: string) =>
      dataGridColumnLayout.getIsSelectableColumn(
        tableRef.current?.getAllFlatColumnsById()[columnId],
      ),
    [],
  );

  const getNavigableColumnIds = React.useCallback(
    () => getColumnIds().filter(getIsSelectableColumnId),
    [getColumnIds, getIsSelectableColumnId],
  );

  const selectRange = React.useCallback(
    (start: CellPosition, end: CellPosition) => {
      tableRef.current?.selectCellRange({
        anchorRowId: start.rowId,
        anchorColumnId: start.columnId,
        focusRowId: end.rowId,
        focusColumnId: end.columnId,
      });
    },
    [],
  );

  const {
    revealCell,
    focusCellElement,
    focusCell,
    getFirstVisibleRowIndex,
    focusEntryCell,
  } = useDataGridFocus({
    tableRef,
    dataGridRef,
    headerRef,
    rowMapRef,
    rowVirtualizerRef,
    columnVirtualizerRef,
    pendingFocusRef,
    lastFocusedCellRef,
    getColumnIds,
    getNavigableColumnIds,
  });

  const { table, columnSizeVars } = useDataGridTable({
    data,
    columns,
    props,
    propsRef,
    dataPropRef,
    setPendingEdit,
    tableRef,
    messagesRef,
    editSessionRef,
    focusCellElement,
    getFocusedCell,
    getNavigableColumnIds,
    getIsSelectableColumnId,
  });

  const hasRowAdd = !props.readOnly && !!props.createRowForAddAction;

  const rowSize = table.getRowSize();

  const dragDepsRef = useValueAsRef({
    selectRange,
    rowSize,
  });

  const onRowsEndReachedRef = useValueAsRef(onRowsEndReached);
  const reportRowsEndIfInView = React.useCallback(
    (rowVirtualizer: Virtualizer<HTMLDivElement, Element>) => {
      const rowCount = rowVirtualizer.options.count;
      const lastVisibleRow = rowVirtualizer.getVirtualItems().at(-1);
      if (
        rowCount === 0 ||
        (lastVisibleRow &&
          lastVisibleRow.index >= rowCount - 1 - ROWS_END_REACHED_DISTANCE)
      ) {
        onRowsEndReachedRef.current?.();
      }
    },
    [onRowsEndReachedRef],
  );
  const rowVirtualizerOptions = React.useMemo<
    Pick<VirtualizerOptions<HTMLDivElement, Element>, 'overscan' | 'onChange'>
  >(
    () => ({ overscan: OVERSCAN, onChange: reportRowsEndIfInView }),
    [reportRowsEndIfInView],
  );
  const runAddRowAction = React.useCallback(
    async (trigger: CreateRowDetails, columnId: string | undefined) => {
      const { readOnly, createRowForAddAction } = propsRef.current;
      if (readOnly || !createRowForAddAction) return;

      let row: TData | null;
      try {
        row = await createRowForAddAction(trigger);
      } catch {
        toast.error(t('Could not add the record. Try again.'));
        return;
      }
      const currentTable = tableRef.current;
      if (!row || !currentTable) return;

      const [rowId] = currentTable.addRows(
        [row],
        trigger.reason === 'insert-below'
          ? { afterRowId: trigger.afterRowId }
          : undefined,
      );
      if (!rowId || !columnId) return;

      currentTable.clearSelection();
      if (trigger.reason === 'insert-below') {
        focusCell(rowId, columnId);
        return;
      }
      currentTable.setFocusedCell(rowId, columnId);
      scrollToEndOnceRendered({
        container: dataGridRef.current,
        rowId,
        framesLeft: MAX_FRAMES_TO_WAIT_FOR_ROW,
        onDone: () => focusCellElement({ rowId, columnId }, false),
      });
    },
    [propsRef, focusCell, focusCellElement],
  );

  const onRowAdd = React.useCallback(
    (
      event?:
        | React.MouseEvent<HTMLDivElement>
        | React.KeyboardEvent<HTMLDivElement>,
    ) =>
      runAddRowAction(
        { reason: 'add-row-press', event },
        getNavigableColumnIds().find(getIsSelectableColumnId),
      ),
    [runAddRowAction, getNavigableColumnIds, getIsSelectableColumnId],
  );

  const { skipDataGridTabStop, focusColumnHeader, onColumnHeaderKeyDown } =
    useDataGridHeaderKeyboard({
      tableRef,
      dataGridRef,
      headerRef,
      getColumnIds,
      getNavigableColumnIds,
      focusCell,
    });

  useDataGridKeyboard({
    tableRef,
    dataGridRef,
    rowVirtualizerRef,
    propsRef,
    getIsSelectableColumnId,
    getNavigableColumnIds,
    runAddRowAction,
    focusEntryCell,
    focusColumnHeader,
    onColumnHeaderKeyDown,
    skipDataGridTabStop,
  });

  useDataGridGlobalKeyboard({ tableRef, dataGridRef });

  useDataGridFocusEffects({
    table,
    tableRef,
    dataGridRef,
    pendingFocusRef,
    lastFocusedCellRef,
    revealCell,
    focusCellElement,
    focusCell,
    getFirstVisibleRowIndex,
    getFocusedCell,
    getNavigableColumnIds,
  });

  useDataGridScreenReaderA11y({ table, tableRef, editSessionRef, messagesRef });

  const dataGridBodyEventHandlers = useDataGridPointer({
    table,
    tableRef,
    dataGridRef,
    getFocusedCell,
    selectRange,
    focusCell,
    focusCellElement,
  });

  useDataGridDragScroll({
    table,
    tableRef,
    dataGridRef,
    headerRef,
    footerRef,
    dragDepsRef,
    getColumnIds,
  });

  const dataGridBodyProps = React.useMemo(
    () => ({
      ...dataGridBodyEventHandlers,
      style: {
        contain: 'strict',
      } satisfies React.CSSProperties,
    }),
    [dataGridBodyEventHandlers],
  );

  return React.useMemo(
    () => ({
      table,
      dataGridRef,
      headerRef,
      footerRef,
      rowMapRef,
      rowVirtualizerRef,
      columnVirtualizerRef,
      rowVirtualizerOptions,
      dataGridBodyProps,
      columnSizeVars,
      onRowAdd: hasRowAdd ? onRowAdd : undefined,
    }),
    [
      table,
      rowVirtualizerOptions,
      dataGridBodyProps,
      columnSizeVars,
      hasRowAdd,
      onRowAdd,
    ],
  );
}

function scrollToEndOnceRendered({
  container,
  rowId,
  framesLeft,
  onDone,
}: {
  container: HTMLDivElement | null;
  rowId: string;
  framesLeft: number;
  onDone: () => void;
}) {
  requestAnimationFrame(() => {
    const isRowRendered = !!container?.querySelector(
      `[data-row-id="${CSS.escape(rowId)}"]`,
    );
    if (!container || isRowRendered || framesLeft <= 0) {
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
      onDone();
      return;
    }
    container.scrollTop = container.scrollHeight;
    scrollToEndOnceRendered({
      container,
      rowId,
      framesLeft: framesLeft - 1,
      onDone,
    });
  });
}

interface UseDataGridProps<TData extends RowData>
  extends Omit<TableOptions<DataGridFeatures, TData>, 'features'> {
  onRowsEndReached?: () => void;
}

export { useDataGrid };
