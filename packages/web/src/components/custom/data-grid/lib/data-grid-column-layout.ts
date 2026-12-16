import type { Column, RowData, Table } from '@tanstack/react-table';
import type * as React from 'react';

import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type {
  ColumnValueReader,
  OnScreenColumns,
  PinnedLayout,
  RowHeightValue,
} from '@/components/custom/data-grid/lib/data-grid-types';

const ROW_HEIGHTS: Record<RowHeightValue, number> = {
  short: 36,
  auto: 36,
};

function renderDefaultCell(context: { renderValue: () => unknown }) {
  return dataGridCellValues.getTextCellValue(context.renderValue());
}

function getHasCustomCellContent<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
) {
  const { cell, meta } = column.columnDef;

  return (
    (!meta?.variant || !!meta.editor) &&
    cell !== undefined &&
    cell !== renderDefaultCell
  );
}

function getHasCustomCell<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
) {
  return !column.columnDef.meta?.editor && getHasCustomCellContent(column);
}

function getColumnsInScreenOrder<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
) {
  return [
    ...table.getStartVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getEndVisibleLeafColumns(),
  ];
}

function getIsSelectableColumn<TData extends RowData>(
  column: Column<DataGridFeatures, TData> | undefined,
) {
  return column?.columnDef.enableCellSelection !== false;
}

function getColumnValueReader<TData extends RowData>(
  column:
    | { accessorFn?: (original: TData, index: number) => unknown }
    | undefined,
): ColumnValueReader<TData> {
  const accessorFn = column?.accessorFn;

  return (row) => accessorFn?.(row.original, row.index);
}

function getColumnLabel<TData extends RowData, TValue = unknown>(
  column: Column<DataGridFeatures, TData, TValue>,
): string {
  const { header, meta } = column.columnDef;
  if (meta?.label) return meta.label;

  return typeof header === 'string' ? header : column.id;
}

function swapItems<T>(items: T[], first: T, second: T) {
  return items.map((item) => {
    if (item === first) return second;
    if (item === second) return first;
    return item;
  });
}

type OnScreenColumnOrSpacer<T> =
  | { type: 'column'; item: T; colIndex: number }
  | { type: 'spacer'; key: string; size: number };

function getOnScreenColumnsWithSpacers<T>(
  items: T[],
  onScreenColumns: OnScreenColumns | null,
): OnScreenColumnOrSpacer<T>[] {
  if (!onScreenColumns) {
    return items.map((item, colIndex) => ({ type: 'column', item, colIndex }));
  }

  const { startCount, centerCount, gapAfter } = onScreenColumns;
  const entries: OnScreenColumnOrSpacer<T>[] = [];

  for (let colIndex = 0; colIndex < startCount; colIndex++) {
    const item = items[colIndex];
    if (item !== undefined) entries.push({ type: 'column', item, colIndex });
  }

  let spacerCount = 0;
  for (const windowItem of onScreenColumns.items) {
    const colIndex = startCount + windowItem.index;
    const item = items[colIndex];
    if (item === undefined) continue;
    if (windowItem.gapBefore > 0) {
      entries.push({
        type: 'spacer',
        key: spacerCount++ === 0 ? 'spacer-start' : `spacer-${spacerCount}`,
        size: windowItem.gapBefore,
      });
    }
    entries.push({ type: 'column', item, colIndex });
  }
  if (gapAfter > 0) {
    entries.push({
      type: 'spacer',
      key: 'spacer-end',
      size: gapAfter,
    });
  }

  for (
    let colIndex = startCount + centerCount;
    colIndex < items.length;
    colIndex++
  ) {
    const item = items[colIndex];
    if (item !== undefined) entries.push({ type: 'column', item, colIndex });
  }

  return entries;
}

function getColumnHeaderStyle(pinnedLayout: PinnedLayout): React.CSSProperties {
  return { ...getPinnedStyle(pinnedLayout), background: 'var(--gray-1)' };
}

function getPinnedLayout<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
): PinnedLayout {
  const pinned = column.getIsPinned();
  if (!pinned) {
    return { pinned, pinnedOffset: '0px' };
  }
  const pinnedColumns = column.table.getPinnedVisibleLeafColumns(pinned);
  const index = pinnedColumns.findIndex(({ id }) => id === column.id);
  const columnsBefore =
    pinned === 'start'
      ? pinnedColumns.slice(0, index)
      : pinnedColumns.slice(index + 1);
  return {
    pinned,
    pinnedOffset:
      columnsBefore.length === 0
        ? '0px'
        : `calc(${columnsBefore
            .map(({ id }) => getColumnSizeVar(id))
            .join(' + ')})`,
  };
}

const CELL_TINTS = {
  tinted: 'bg-(--cell-tint,var(--gray-1))',
  selected: '[--cell-tint:var(--accent-3)]',
} as const;

function getCellLayoutStyle({
  width,
  pinned,
  pinnedOffset,
}: PinnedLayout & { width: string }): React.CSSProperties {
  return { ...getPinnedStyle({ pinned, pinnedOffset }), width };
}

function getPinnedStyle({
  pinned,
  pinnedOffset,
}: PinnedLayout): React.CSSProperties {
  return {
    insetInlineStart: pinned === 'start' ? pinnedOffset : undefined,
    insetInlineEnd: pinned === 'end' ? pinnedOffset : undefined,
    position: pinned ? 'sticky' : 'relative',
    zIndex: pinned ? 20 : undefined,
  };
}

function getHeaderSizeVar(headerId: string) {
  return getSizeVar('header', headerId);
}

function getColumnSizeVar(columnId: string) {
  return getSizeVar('col', columnId);
}

function getColumnFitSize({
  gridElement,
  columnId,
  minSize,
  maxSize,
}: {
  gridElement: HTMLElement;
  columnId: string;
  minSize: number;
  maxSize: number;
}): number | null {
  const cellElements = gridElement.querySelectorAll<HTMLElement>(
    `:is([data-slot="data-grid-header-cell"], [data-slot="data-grid-cell"])[data-column-id="${CSS.escape(
      columnId,
    )}"]`,
  );
  if (cellElements.length === 0) return null;

  const measurer = document.createElement('div');
  measurer.setAttribute('aria-hidden', 'true');
  Object.assign(measurer.style, {
    position: 'absolute',
    top: '0',
    insetInlineStart: '0',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    visibility: 'hidden',
    pointerEvents: 'none',
    contain: 'layout style',
  });

  for (const cellElement of cellElements) {
    const clone = cellElement.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    Object.assign(clone.style, {
      position: 'static',
      width: 'max-content',
      minWidth: '0',
      maxWidth: 'none',
    });
    for (const element of clone.querySelectorAll<HTMLElement>('*')) {
      element.style.whiteSpace = 'nowrap';
      element.style.flexWrap = 'nowrap';
      element.style.webkitLineClamp = 'unset';
    }
    measurer.append(clone);
  }

  gridElement.append(measurer);
  let contentSize = 0;
  for (const clone of measurer.children) {
    contentSize = Math.max(contentSize, clone.getBoundingClientRect().width);
  }
  measurer.remove();

  return Math.min(maxSize, Math.max(minSize, Math.ceil(contentSize)));
}

let rootFontScale: number | null = null;

function getRootFontScale(): number {
  if (rootFontScale !== null) return rootFontScale;
  if (typeof document === 'undefined') return 1;
  const fontSize = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  rootFontScale = fontSize > 0 ? fontSize / 16 : 1;
  window.addEventListener(
    'resize',
    () => {
      rootFontScale = null;
    },
    { once: true },
  );
  return rootFontScale;
}

function getRowHeightValue(rowHeight: RowHeightValue): number {
  return Math.round(ROW_HEIGHTS[rowHeight] * getRootFontScale());
}

function getSizeVar(prefix: string, id: string) {
  return `calc(var(--${prefix}-${id.replace(/[^\w-]/g, '\\$&')}-size) * 1px)`;
}

export const dataGridColumnLayout = {
  renderDefaultCell,
  getHasCustomCellContent,
  getHasCustomCell,
  getIsSelectableColumn,
  getColumnValueReader,
  getColumnLabel,
  swapItems,
  getOnScreenColumnsWithSpacers,
  getColumnHeaderStyle,
  getPinnedLayout,
  CELL_TINTS,
  getColumnsInScreenOrder,
  getCellLayoutStyle,
  getHeaderSizeVar,
  getColumnSizeVar,
  getColumnFitSize,
  getRowHeightValue,
};
