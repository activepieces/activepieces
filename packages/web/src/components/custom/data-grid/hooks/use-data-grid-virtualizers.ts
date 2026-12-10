import type { Column, RowData } from '@tanstack/react-table';
import {
  defaultRangeExtractor,
  type Range,
  useVirtualizer,
  type VirtualItem,
  type Virtualizer,
} from '@tanstack/react-virtual';
import * as React from 'react';

import type { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { useIsomorphicLayoutEffect as useLayoutEffect } from '@/components/custom/data-grid/hooks/use-isomorphic-layout-effect';
import { useValueAsRef } from '@/components/custom/data-grid/hooks/use-value-as-ref';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type { OnScreenColumns } from '@/components/custom/data-grid/lib/data-grid-types';

const VIEWPORT_OFFSET = 1;
const COLUMN_OVERSCAN = 2;
const SCROLL_JUMP_EXIT_ROWS_PER_COMMIT = 2;

export function useDataGridVirtualizers<TData extends RowData>({
  table,
  dataGridRef,
  rowMapRef,
  rowVirtualizerRef,
  columnVirtualizerRef,
  rowVirtualizerOptions,
  insets,
  isColumnVirtualizationEnabled,
}: UseDataGridVirtualizersParams<TData>) {
  const rows = table.getRowModel().rows;
  const rowSize = table.getRowSize();
  const startColumns = table.getStartVisibleLeafColumns();
  const centerColumns = table.getCenterVisibleLeafColumns();
  const startWidth = getColumnsWidth(startColumns);
  const centerWidth = getColumnsWidth(centerColumns);
  const endWidth = getColumnsWidth(table.getEndVisibleLeafColumns());

  const isScrollJumpingRef = React.useRef(false);
  const [jumpEndCount, setJumpEndCount] = React.useState(0);

  const rowRangeExtractor = React.useCallback(
    ({ startIndex, endIndex, overscan: overscanProp, count }: Range) => {
      const overscan = isScrollJumpingRef.current ? 0 : overscanProp;
      const direction = rowVirtualizerRef.current?.scrollDirection ?? null;
      const before =
        direction === 'forward'
          ? Math.ceil(overscan / 3)
          : direction === 'backward'
          ? overscan * 2 - Math.ceil(overscan / 3)
          : overscan;
      const total = getRowWindowSize({
        viewportHeight: rowVirtualizerRef.current?.scrollRect?.height ?? 0,
        rowSize,
        overscan: overscanProp,
        count,
        fallbackVisibleCount: endIndex - startIndex + 1,
      });
      let start = Math.max(0, Math.min(startIndex - before, count - total));
      const focusedRowId = table.getFocusedCell()?.row.id;
      const focusedRowIndex =
        focusedRowId === undefined
          ? -1
          : dataGridSelection.getRowDisplayIndex(table, focusedRowId);
      if (focusedRowIndex !== -1 && focusedRowIndex === start - 1) start--;
      else if (focusedRowIndex === start + total) start++;
      const indexes: number[] = [];
      if (focusedRowIndex !== -1 && focusedRowIndex < start) {
        indexes.push(focusedRowIndex);
      }
      for (let index = start; index < start + total; index++) {
        indexes.push(index);
      }
      if (focusedRowIndex >= start + total && focusedRowIndex < count) {
        indexes.push(focusedRowIndex);
      }
      return indexes;
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- a new row order moves the focused row and a finished jump restores overscan, so `rows` and `jumpEndCount` re-run the extractor
    [table, rowVirtualizerRef, rowSize, rows, jumpEndCount],
  );

  const getRowKey = React.useCallback(
    (index: number) => `${index}:${rowSize}`,
    [rowSize],
  );

  const rowVirtualizer = useVirtualizer({
    ...rowVirtualizerOptions,
    rangeExtractor: rowRangeExtractor,
    count: rows.length,
    getScrollElement: () => dataGridRef.current,
    getItemKey: getRowKey,
    estimateSize: () => rowSize,
    scrollPaddingStart: VIEWPORT_OFFSET,
    scrollPaddingEnd: insets.start + insets.end + VIEWPORT_OFFSET,
  });

  const centerColumnsRef = useValueAsRef(centerColumns);

  const columnRangeExtractor = React.useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      const activeColumnIds = [
        table.getFocusedCell()?.column.id,
        table.atoms.editingCell.get()?.columnId,
      ];
      for (const columnId of activeColumnIds) {
        if (!columnId) continue;
        const index = centerColumnsRef.current.findIndex(
          (column) => column.id === columnId,
        );
        if (index !== -1 && !indexes.includes(index)) indexes.push(index);
      }
      return indexes.sort((a, b) => a - b);
    },
    [table, centerColumnsRef],
  );

  const columnVirtualizer = useVirtualizer({
    horizontal: true,
    enabled: isColumnVirtualizationEnabled,
    count: centerColumns.length,
    getScrollElement: () => dataGridRef.current,
    estimateSize: (index) => centerColumns[index]?.getSize() ?? 0,
    getItemKey: (index) => centerColumns[index]?.id ?? index,
    overscan: COLUMN_OVERSCAN,
    paddingStart: startWidth,
    scrollPaddingStart: startWidth + VIEWPORT_OFFSET,
    scrollPaddingEnd: endWidth + VIEWPORT_OFFSET,
    rangeExtractor: columnRangeExtractor,
  });

  const scrollOffset = rowVirtualizer.scrollOffset ?? 0;
  const committedScrollRef = React.useRef({
    offset: scrollOffset,
    isJumping: false,
  });
  const scrollDelta = Math.abs(
    scrollOffset - committedScrollRef.current.offset,
  );
  const isScrolling =
    rowVirtualizer.isScrolling || columnVirtualizer.isScrolling;
  const isScrollJumping =
    rowVirtualizer.isScrolling &&
    scrollDelta >
      rowSize *
        (committedScrollRef.current.isJumping
          ? SCROLL_JUMP_EXIT_ROWS_PER_COMMIT
          : rowVirtualizer.options.overscan * 2);
  const deferredIsScrolling = React.useDeferredValue(isScrolling);

  useLayoutEffect(() => {
    if (isScrollJumpingRef.current && !isScrollJumping) {
      setJumpEndCount((count) => count + 1);
    }
  }, [isScrollJumping]);

  useLayoutEffect(() => {
    committedScrollRef.current = {
      offset: scrollOffset,
      isJumping: isScrollJumping,
    };
    isScrollJumpingRef.current = isScrollJumping;
  });

  const onScreenColumnsKey = isColumnVirtualizationEnabled
    ? getOnScreenColumnsKey({
        virtualizer: columnVirtualizer,
        startCount: startColumns.length,
        centerCount: centerColumns.length,
        centerStart: startWidth,
        centerEnd: startWidth + centerWidth,
      })
    : '';

  const onScreenColumns = React.useMemo(
    () => parseOnScreenColumnsKey(onScreenColumnsKey),
    [onScreenColumnsKey],
  );

  useLayoutEffect(() => {
    columnVirtualizerRef.current = columnVirtualizer;
    return () => {
      if (columnVirtualizerRef.current === columnVirtualizer) {
        columnVirtualizerRef.current = null;
      }
    };
  }, [columnVirtualizerRef, columnVirtualizer]);

  useLayoutEffect(() => {
    rowVirtualizerRef.current = rowVirtualizer;
    return () => {
      if (rowVirtualizerRef.current === rowVirtualizer) {
        rowVirtualizerRef.current = null;
      }
    };
  }, [rowVirtualizerRef, rowVirtualizer]);

  const rowHeight = table.state.rowHeight;
  useLayoutEffect(() => {
    const rafId = requestAnimationFrame(() => {
      rowVirtualizer.measure();
      columnVirtualizer.measure();
      if (rowHeight === 'auto') {
        rowMapRef.current.forEach((node) =>
          rowVirtualizer.measureElement(node),
        );
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    rowHeight,
    rowMapRef,
    rowVirtualizer,
    columnVirtualizer,
    table.state.columnOrder,
    table.state.columnPinning,
    table.state.columnSizing,
    table.state.columnVisibility,
    table.state.sorting,
  ]);

  const virtualRows = rowVirtualizer.getVirtualItems();
  const focusedRowId = table.getFocusedCell()?.row.id;
  const rowSlots = getRowSlots(virtualRows, {
    focusedRowIndex:
      focusedRowId === undefined
        ? -1
        : dataGridSelection.getRowDisplayIndex(table, focusedRowId),
    viewportHeight: rowVirtualizer.scrollRect?.height ?? 0,
    rowSize,
    overscan: rowVirtualizer.options.overscan,
    count: rows.length,
  });

  const getVirtualRowKey = (index: number) => getRowSlotKey(index, rowSlots);

  return {
    rowVirtualizer,
    virtualRows,
    getVirtualRowKey,
    onScreenColumns,
    scrollOffset,
    isScrolling,
    deferredIsScrolling,
    isScrollJumping,
  };
}

function getColumnsWidth<TData extends RowData>(
  columns: Column<DataGridFeatures, TData>[],
) {
  let width = 0;
  for (const column of columns) width += column.getSize();
  return width;
}

interface RowSlots {
  windowLength: number;
  spareKey: number;
  anchorIndex: number | null;
}

function getRowWindowSize({
  viewportHeight,
  rowSize,
  overscan,
  count,
  fallbackVisibleCount,
}: {
  viewportHeight: number;
  rowSize: number;
  overscan: number;
  count: number;
  fallbackVisibleCount: number;
}) {
  const visibleCount =
    viewportHeight > 0
      ? Math.ceil(viewportHeight / rowSize) + 1
      : fallbackVisibleCount;
  return Math.min(count, visibleCount + overscan * 2);
}

function getRowSlots(
  items: VirtualItem[],
  {
    focusedRowIndex,
    ...windowOptions
  }: { focusedRowIndex: number } & Omit<
    Parameters<typeof getRowWindowSize>[0],
    'fallbackVisibleCount'
  >,
): RowSlots {
  const first = items[0];
  const second = items[1];
  const last = items.at(-1);
  const pinnedIndex =
    first && second && last && last.index - first.index + 1 !== items.length
      ? second.index - first.index > 1
        ? first.index
        : last.index
      : null;
  const windowLength = Math.max(
    pinnedIndex === null ? items.length : items.length - 1,
    1,
  );
  const spareKey = Math.max(
    windowLength,
    getRowWindowSize({ ...windowOptions, fallbackVisibleCount: windowLength }),
  );
  const isFocusedRowMounted =
    focusedRowIndex !== -1 &&
    items.some((item) => item.index === focusedRowIndex);
  return {
    windowLength: spareKey,
    spareKey,
    anchorIndex: pinnedIndex ?? (isFocusedRowMounted ? focusedRowIndex : null),
  };
}

function getRowSlotKey(
  index: number,
  { windowLength, spareKey, anchorIndex }: RowSlots,
) {
  if (anchorIndex === null) return index % windowLength;
  const anchorKey = anchorIndex % spareKey;
  if (index === anchorIndex) return anchorKey;
  const key = index % windowLength;
  return key === anchorKey ? spareKey : key;
}

function getOnScreenColumnsKey(params: {
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  startCount: number;
  centerCount: number;
  centerStart: number;
  centerEnd: number;
}) {
  const { virtualizer, startCount, centerCount, centerStart, centerEnd } =
    params;
  const items = virtualizer.getVirtualItems();
  if (centerCount > 0 && items.length === 0) return '';
  let offset = centerStart;
  let itemsKey = '';
  for (const item of items) {
    itemsKey += `${item.index}:${item.start - offset},`;
    offset = item.end;
  }
  return `${startCount}|${centerCount}|${centerEnd - offset}|${itemsKey}`;
}

function parseOnScreenColumnsKey(key: string): OnScreenColumns | null {
  if (!key) return null;
  const [startCount, centerCount, gapAfter, items = ''] = key.split('|');
  return {
    startCount: Number(startCount),
    centerCount: Number(centerCount),
    gapAfter: Number(gapAfter),
    items: items
      .split(',')
      .filter(Boolean)
      .map((item) => {
        const [index, gapBefore] = item.split(':').map(Number);
        return { index: index ?? 0, gapBefore: gapBefore ?? 0 };
      }),
  };
}

type UseDataGridVirtualizersParams<TData extends RowData> = Pick<
  ReturnType<typeof useDataGrid<TData>>,
  | 'table'
  | 'dataGridRef'
  | 'rowMapRef'
  | 'rowVirtualizerRef'
  | 'columnVirtualizerRef'
  | 'rowVirtualizerOptions'
> & {
  insets: ViewportInsets;
  isColumnVirtualizationEnabled: boolean;
};

export type ViewportInsets = {
  start: number;
  end: number;
  headerHeight: number;
};
