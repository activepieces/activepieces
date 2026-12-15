import {
  type Cell,
  type CellData,
  type Column,
  type OnChangeFn,
  type RowData,
  type Table,
  type TableFeature,
  type TableFeatures,
  type Updater,
} from '@tanstack/react-table';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type {
  AddRowsOptions,
  CellPosition,
  CellUpdate,
  ClipboardContent,
  ClipboardNotice,
  ContextMenuState,
  CreateRowDetails,
  CreateRowsDetails,
  DataChangeDetails,
  EditingCell,
  NavigationDirection,
  RowHeightValue,
  StartEditingOptions,
  StopEditingOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import type {
  DataGridHistoryEntry,
  HistoryDirection,
} from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

type DataGridInstance = Table<DataGridFeatures, RowData>;
type DataGridColumnInstance = Column<DataGridFeatures, RowData>;
type DataGridCellInstance = Cell<DataGridFeatures, RowData>;

interface TableState_DataGridRowHeight {
  rowHeight: RowHeightValue;
}

interface Table_DataGridRowHeight {
  getRowHeight: () => RowHeightValue;
  getRowSize: () => number;
}

interface TableState_DataGridCellEditing {
  editingCell: EditingCell | null;
}

interface TableOptions_DataGridCellEditing {
  onEditingCellChange?: OnChangeFn<EditingCell | null>;
}

interface ColumnDef_DataGridCellEditing {
  enableCellEditing?: boolean;
}

interface ColumnDef_DataGridColumnOrdering {
  enableOrdering?: boolean;
}

interface Column_DataGridColumnOrdering {
  getCanOrder: () => boolean;
  move: (step: number) => void;
}

interface Table_DataGridCellEditing {
  getEditingCell: () => EditingCell | null;
  setEditingCell: (updater: Updater<EditingCell | null>) => void;
  stopEditing: (options?: StopEditingOptions) => void;
  getEditingDraft: () => { value: unknown } | null;
  setEditingDraft: (value: unknown) => void;
  discardEditingDraft: () => void;
}

interface Column_DataGridCellEditing {
  getCanEdit: () => boolean;
}

interface Cell_DataGridCellEditing {
  getIsEditing: () => boolean;
  startEditing: (options?: StartEditingOptions) => void;
}

interface TableOptions_DataGridData<TData extends RowData> {
  onDataChange?: (data: TData[], details: DataChangeDetails<TData>) => void;
  createRowForAddAction?: (
    details: CreateRowDetails,
  ) => TData | null | Promise<TData | null>;
  createRowsForPaste?: (details: CreateRowsDetails) => Promise<TData[]>;
  insertPastedRowsPastLoadedRows: (
    rowValues: Record<string, unknown>[],
  ) => void;
  enableRowDeletion?: boolean;
  enableUndoRedo?: boolean;
  onUndo?: (table: Table<DataGridFeatures, TData>) => void;
  onRedo?: (table: Table<DataGridFeatures, TData>) => void;
  readOnly?: boolean;
}

interface Table_DataGridData<TData extends RowData> {
  commitCellUpdates: () => void;
  subscribeCell: (
    rowId: string,
    columnId: string,
    listener: () => void,
  ) => () => void;
  clearCells: (cells: CellPosition[]) => void;
  updateCells: (updates: CellUpdate[]) => void;
  addRows: (rows: TData[], options?: AddRowsOptions) => string[];
  deleteRows: (rowIds: string[]) => void;
  undo: () => void;
  redo: () => void;
  applyHistoryEntry: (params: {
    entry: DataGridHistoryEntry;
    direction: HistoryDirection;
  }) => void;
}

interface Cell_DataGridData {
  setValue: (value: unknown) => void;
}

interface TableState_DataGridNavigation {
  focusedHeaderColumnId: string | null;
}

interface TableOptions_DataGridNavigation {
  onCellFocus?: (cell: CellPosition) => void;
  onFocusedHeaderColumnIdChange?: OnChangeFn<string | null>;
}

interface NavigateOptions {
  extend?: boolean;
  pageSize?: number;
}

interface Table_DataGridNavigation {
  getNavigationTarget: (
    from: CellPosition,
    direction: NavigationDirection,
    options?: NavigateOptions,
  ) => CellPosition | null;
  navigate: (
    direction: NavigationDirection,
    options?: NavigateOptions,
  ) => CellPosition | null;
  getFocusedHeaderColumnId: () => string | null;
  setFocusedHeaderColumnId: (updater: Updater<string | null>) => void;
}

interface TableOptions_DataGridClipboard {
  enablePaste?: boolean;
  hasMoreRows?: boolean;
  onClipboardNotice?: (notice: ClipboardNotice) => void;
}

interface PasteCellsOptions {
  clipboard?: ClipboardContent;
}

interface Table_DataGridClipboard {
  getSelectedCells: () => CellPosition[];
  copySelectedCells: () => Promise<void>;
  cutSelectedCells: () => Promise<void>;
  pasteCells: (options?: PasteCellsOptions) => Promise<void>;
}

interface TableState_DataGridSelection {
  cellDragAnchor: CellPosition | null;
  contextMenu: ContextMenuState;
}

interface TableOptions_DataGridSelection {
  onCellDragAnchorChange?: OnChangeFn<CellPosition | null>;
  onContextMenuChange?: OnChangeFn<ContextMenuState>;
}

interface Table_DataGridSelection {
  getHasCellRangeSelection: () => boolean;
  getHasRowSelection: () => boolean;
  getIsCellSelected: (rowId: string, columnId: string) => boolean;
  clearSelection: () => void;
  clearRowSelection: () => void;
  selectAllDataCells: () => void;
  extendCellSelectionTo: (cell: CellPosition) => void;
  getCellDragAnchor: () => CellPosition | null;
  startCellDrag: (cell: CellPosition) => void;
  endCellDrag: () => void;
  openContextMenu: (position: { x: number; y: number }) => void;
  closeContextMenu: () => void;
}

/* eslint-disable @typescript-eslint/no-unused-vars */
declare module '@tanstack/react-table' {
  interface Plugins {
    dataGridRowHeightFeature: TableFeature;
    dataGridCellEditingFeature: TableFeature;
    dataGridColumnOrderingFeature: TableFeature;
    dataGridDataFeature: TableFeature;
    dataGridNavigationFeature: TableFeature;
    dataGridClipboardFeature: TableFeature;
    dataGridSelectionFeature: TableFeature;
  }

  interface TableState_FeatureMap {
    dataGridRowHeightFeature: TableState_DataGridRowHeight;
    dataGridCellEditingFeature: TableState_DataGridCellEditing;
    dataGridNavigationFeature: TableState_DataGridNavigation;
    dataGridSelectionFeature: TableState_DataGridSelection;
  }

  interface TableOptions_FeatureMap<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
  > {
    dataGridCellEditingFeature: TableOptions_DataGridCellEditing;
    dataGridDataFeature: TableOptions_DataGridData<TData>;
    dataGridNavigationFeature: TableOptions_DataGridNavigation;
    dataGridClipboardFeature: TableOptions_DataGridClipboard;
    dataGridSelectionFeature: TableOptions_DataGridSelection;
  }

  interface ColumnDef_FeatureMap<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData,
  > {
    dataGridCellEditingFeature: ColumnDef_DataGridCellEditing;
    dataGridColumnOrderingFeature: ColumnDef_DataGridColumnOrdering;
  }

  interface Table_FeatureMap<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
  > {
    dataGridRowHeightFeature: Table_DataGridRowHeight;
    dataGridCellEditingFeature: Table_DataGridCellEditing;
    dataGridDataFeature: Table_DataGridData<TData>;
    dataGridNavigationFeature: Table_DataGridNavigation;
    dataGridClipboardFeature: Table_DataGridClipboard;
    dataGridSelectionFeature: Table_DataGridSelection;
  }

  interface Column_FeatureMap<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
  > {
    dataGridCellEditingFeature: Column_DataGridCellEditing;
    dataGridColumnOrderingFeature: Column_DataGridColumnOrdering;
  }

  interface Cell_FeatureMap {
    dataGridCellEditingFeature: Cell_DataGridCellEditing;
    dataGridDataFeature: Cell_DataGridData;
  }
}
/* eslint-enable @typescript-eslint/no-unused-vars */

export type {
  ColumnDef_DataGridColumnOrdering,
  DataGridCellInstance,
  DataGridColumnInstance,
  DataGridInstance,
  NavigateOptions,
  PasteCellsOptions,
  TableOptions_DataGridCellEditing,
  TableOptions_DataGridNavigation,
  TableOptions_DataGridSelection,
};
