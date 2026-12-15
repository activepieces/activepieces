import type {
  Cell,
  ColumnPinningPosition,
  RowData,
} from '@tanstack/react-table';
import type * as React from 'react';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { DataGridHistoryEntry } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

export type RowHeightValue = 'short' | 'auto';

export type NavigationDirection =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'home'
  | 'end'
  | 'ctrl+up'
  | 'ctrl+down'
  | 'ctrl+home'
  | 'ctrl+end'
  | 'pageup'
  | 'pagedown'
  | 'pageleft'
  | 'pageright'
  | 'tab'
  | 'shift+tab';

export interface ColumnSelectOption {
  label: string;
  value: string;
}

type PlainColumnVariant = 'long-text' | 'number' | 'date' | 'datetime';

type ColumnVariantMeta =
  | { variant?: PlainColumnVariant }
  | { variant: 'select'; options: ColumnSelectOption[] };

export type DataGridColumnMeta = {
  label?: string;
  icon?: React.ComponentType<React.ComponentProps<'svg'>>;
  iconLabel?: string;
  description?: string;
  wrap?: boolean;
  hideCells?: boolean;
  editor?: React.ComponentType<CellEditorProps>;
  parseValue?: (text: string) => unknown;
  renderMenu?: (props: { onClose: () => void }) => React.ReactNode;
} & ColumnVariantMeta;

export interface CellEditorProps {
  columnId: string;
  value: unknown;
  pendingChar: string | null;
  onCommit: (value: unknown) => void;
  onChange: (value: unknown) => void;
}

export interface CellPosition {
  rowId: string;
  columnId: string;
}

export interface EditingCell extends CellPosition {
  pendingChar?: string;
}

export interface StartEditingOptions {
  pendingChar?: string;
}

export interface StopEditingOptions {
  direction?: NavigationDirection;
}

export interface CellUpdate {
  rowId: string;
  columnId: string;
  value: unknown;
}

export interface UpdateCellsOptions {
  addsHistoryEntry?: boolean;
}

export interface CellChange {
  rowId: string;
  columnId: string;
  previousValue: unknown;
  newValue: unknown;
}

export type DataChangeReason =
  | 'edit'
  | 'paste'
  | 'update-cells'
  | 'add-rows'
  | 'delete-rows'
  | 'undo'
  | 'redo';

export interface DataChangeDetails<TData = unknown> {
  reason: DataChangeReason;
  changes: CellChange[];
  addedRows: TData[];
  removedRows: TData[];
  historyEntry: DataGridHistoryEntry | null;
  mergesIntoLastEntry: boolean;
}

export interface AddRowsOptions {
  afterRowId?: string;
}

export type CreateRowDetails =
  | {
      reason: 'add-row-press';
      event?:
        | React.MouseEvent<HTMLDivElement>
        | React.KeyboardEvent<HTMLDivElement>;
    }
  | { reason: 'insert-below'; event: KeyboardEvent; afterRowId: string };

export interface CreateRowsDetails {
  reason: 'paste';
  count: number;
}

export interface ClipboardContent {
  text: string;
  html: string;
}

export interface ColumnValueReader<TData extends RowData = RowData> {
  (row: { original: TData; index: number }): unknown;
}

interface OnScreenCenterColumn {
  index: number;
  gapBefore: number;
}

export interface OnScreenColumns {
  items: OnScreenCenterColumn[];
  gapAfter: number;
  startCount: number;
  centerCount: number;
}

export interface DataGridCellProps<TData extends RowData> {
  cell: Cell<DataGridFeatures, TData>;
  columnIndex: number;
  width: string;
  rowHeight: RowHeightValue;
  isEditing: boolean;
  isFocused: boolean;
  isSelected: boolean;
  isRowHighlighted: boolean;
  readOnly: boolean;
  pinned: ColumnPinningPosition;
  pinnedOffset: string;
}

export interface PinnedLayout {
  pinned: ColumnPinningPosition;
  pinnedOffset: string;
}

export interface PasteResult {
  cellCount: number;
  addedRowCount: number;
  skippedCount: number;
}

export interface ClipboardNotice {
  variant: 'success' | 'error';
  message: string;
  paste?: PasteResult;
}

export interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
}
