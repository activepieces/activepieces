'use client';

import type { RowData } from '@tanstack/react-table';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import * as React from 'react';

import { DataGridContextMenu } from '@/components/custom/data-grid/data-grid-context-menu';
import { DataGridHeader } from '@/components/custom/data-grid/data-grid-header';
import {
  DataGridRow,
  DataGridRowContext,
} from '@/components/custom/data-grid/data-grid-row';
import type { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import {
  useDataGridVirtualizers,
  type ViewportInsets,
} from '@/components/custom/data-grid/hooks/use-data-grid-virtualizers';
import { useIsomorphicLayoutEffect as useLayoutEffect } from '@/components/custom/data-grid/hooks/use-isomorphic-layout-effect';
import { useValueAsRef } from '@/components/custom/data-grid/hooks/use-value-as-ref';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface DataGridProps<TData extends RowData>
  extends ReturnType<typeof useDataGrid<TData>> {
  height: number;
  loadingRowCount: number;
  loadMoreError: React.ReactNode;
  emptyState: React.ReactNode;
  footerEnd?: React.ReactNode;
  highlightedRowId?: string | null;
}

export function DataGrid<TData extends RowData>(props: DataGridProps<TData>) {
  return (
    <div
      data-slot="data-grid-wrapper"
      className="relative flex w-full flex-col"
    >
      <DataGridContextMenu
        table={props.table}
        dataGridRef={props.dataGridRef}
      />
      <DataGridViewport {...props} />
    </div>
  );
}

const EMPTY_VIEWPORT_INSETS: ViewportInsets = {
  start: 0,
  end: 0,
  headerHeight: 0,
};

function DataGridViewport<TData extends RowData>({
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
  height,
  loadingRowCount,
  loadMoreError,
  emptyState,
  footerEnd,
  highlightedRowId = null,
  onRowAdd: onRowAddProp,
}: DataGridProps<TData>) {
  const rows = table.getRowModel().rows;
  const rowSize = table.getRowSize();
  const leafColumns = table.getAllLeafColumns();
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const headerGroups = table.getHeaderGroups();
  const [insets, setInsets] = React.useState(EMPTY_VIEWPORT_INSETS);

  const isColumnVirtualizationEnabled = headerGroups.length === 1;
  const hasFooter = !!onRowAddProp || !!footerEnd;
  const insetsKey =
    rows.length * rowSize > height
      ? `overflow:${hasFooter}`
      : `${rows.length}:${rowSize}:${hasFooter}`;

  useLayoutEffect(() => {
    const dataGrid = dataGridRef.current;
    if (!dataGrid) return;
    const header = headerRef.current;
    const footer = footerRef.current;

    const measure = () => {
      const gridRect = dataGrid.getBoundingClientRect();
      const next: ViewportInsets = {
        start:
          (header?.getBoundingClientRect().bottom ?? gridRect.top) -
          gridRect.top,
        end:
          gridRect.bottom -
          (footer?.getBoundingClientRect().top ?? gridRect.bottom),
        headerHeight: header?.offsetHeight ?? 0,
      };
      setInsets((prev) =>
        prev.start === next.start &&
        prev.end === next.end &&
        prev.headerHeight === next.headerHeight
          ? prev
          : next,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [dataGrid, header, footer]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [dataGridRef, headerRef, footerRef, insetsKey]);

  const {
    rowVirtualizer,
    virtualRows,
    getVirtualRowKey,
    onScreenColumns,
    scrollOffset,
    isScrolling,
    deferredIsScrolling,
    isScrollJumping,
  } = useDataGridVirtualizers({
    table,
    dataGridRef,
    rowMapRef,
    rowVirtualizerRef,
    columnVirtualizerRef,
    rowVirtualizerOptions,
    insets,
    isColumnVirtualizationEnabled,
  });

  const isReadOnly = !!table.options.readOnly;
  const readOnlyColumnIds = React.useMemo(
    () =>
      new Set(
        leafColumns
          .filter((column) => isReadOnly || !column.getCanEdit())
          .map((column) => column.id),
      ),
    [leafColumns, isReadOnly],
  );

  const headerRowCount = headerGroups.length;
  const isRowSelectionEnabled =
    table.options.enableRowSelection !== false &&
    leafColumns.some((column) => column.id === 'select');

  const slotOrderedVirtualRows = [...virtualRows].sort(
    (first, second) =>
      getVirtualRowKey(first.index) - getVirtualRowKey(second.index),
  );

  const measureRow =
    table.getRowHeight() === 'auto' ? rowVirtualizer.measureElement : null;
  const rowContext = React.useMemo(
    () => ({
      readOnlyColumnIds,
      rowMapRef,
      headerRowCount,
      isRowSelectionEnabled,
      measureRow,
      highlightedRowId,
    }),
    [
      readOnlyColumnIds,
      rowMapRef,
      headerRowCount,
      isRowSelectionEnabled,
      measureRow,
      highlightedRowId,
    ],
  );

  const onRowAddRef = useValueAsRef(onRowAddProp);

  const onRowAdd = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      void onRowAddRef.current?.(event);
    },
    [onRowAddRef],
  );

  const onDataGridContextMenu = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
    },
    [],
  );

  const onFooterCellKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!onRowAddRef.current) return;

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        void onRowAddRef.current(event);
      }
    },
    [onRowAddRef],
  );

  return (
    <div
      role="grid"
      aria-label={t('Data grid')}
      aria-rowcount={rows.length + headerRowCount + (hasFooter ? 1 : 0)}
      aria-colcount={visibleColumnCount}
      aria-multiselectable="true"
      data-slot="data-grid"
      tabIndex={0}
      ref={dataGridRef}
      className="relative isolate grid overflow-auto overscroll-x-contain rounded-md border select-none focus:outline-none"
      style={{
        ...columnSizeVars,
        maxHeight: `${height}px`,
      }}
      onContextMenu={onDataGridContextMenu}
    >
      <DataGridHeader
        table={table}
        headerRef={headerRef}
        headerGroups={headerGroups}
        onScreenColumns={onScreenColumns}
      />
      <div
        role="rowgroup"
        data-slot="data-grid-body"
        {...dataGridBodyProps}
        className="relative grid"
        style={{
          ...dataGridBodyProps.style,
          height: `${
            rowVirtualizer.getTotalSize() +
            (loadMoreError ? 1 : loadingRowCount) * rowSize
          }px`,
        }}
      >
        <div
          data-slot="data-grid-rows"
          data-pinned={isScrollJumping ? '' : undefined}
          className="relative h-0 data-pinned:sticky"
          style={
            isScrollJumping
              ? {
                  top: insets.headerHeight,
                  transform: `translateY(${-scrollOffset}px)`,
                }
              : undefined
          }
        >
          <DataGridRowContext value={rowContext}>
            {slotOrderedVirtualRows.map((virtualItem) => {
              const row = rows[virtualItem.index];
              if (!row) return null;

              return (
                <DataGridRow
                  key={getVirtualRowKey(virtualItem.index)}
                  row={row}
                  leafColumns={leafColumns}
                  virtualItem={virtualItem}
                  onScreenColumns={onScreenColumns}
                  isScrolling={isScrolling || deferredIsScrolling}
                />
              );
            })}
          </DataGridRowContext>
          {loadMoreError ? (
            <div
              role="row"
              data-slot="data-grid-load-more-error"
              className="absolute flex w-full border-b bg-gray-1"
              style={{
                height: `${rowSize}px`,
                minWidth: table.getTotalSize(),
                transform: `translateY(${rowVirtualizer.getTotalSize()}px)`,
              }}
            >
              <div
                role="gridcell"
                className="sticky inset-s-0 flex items-center px-3 whitespace-nowrap"
              >
                {loadMoreError}
              </div>
            </div>
          ) : (
            Array.from({ length: loadingRowCount }, (_, index) => (
              <DataGridLoadingRow
                key={index}
                table={table}
                top={rowVirtualizer.getTotalSize() + index * rowSize}
                height={rowSize}
              />
            ))
          )}
        </div>
      </div>
      {rows.length === 0 && emptyState}
      {hasFooter && (
        <div
          role="rowgroup"
          data-slot="data-grid-footer"
          ref={footerRef}
          className="sticky bottom-0 z-30 grid border-t bg-gray-1"
        >
          <div
            role="row"
            aria-rowindex={headerRowCount + rows.length + 1}
            data-slot="data-grid-add-row"
            tabIndex={-1}
            className="flex h-10 w-full items-center"
            style={{ minWidth: table.getTotalSize() }}
          >
            {onRowAddProp && (
              <div
                role="gridcell"
                tabIndex={0}
                data-testid="data-grid-add-row"
                className="sticky inset-s-0 flex h-full items-center gap-2 px-3 text-gray-11 transition-colors hover:bg-gray-3 focus:bg-gray-3 focus:outline-none"
                onClick={onRowAdd}
                onKeyDown={onFooterCellKeyDown}
              >
                <Plus className="size-3.5" />
                <span className="text-sm">{t('New record')}</span>
              </div>
            )}
            {footerEnd && (
              <div
                role="gridcell"
                className="sticky inset-e-0 ms-auto flex h-full items-center px-3"
              >
                {footerEnd}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DataGridLoadingRow<TData extends RowData>({
  table,
  top,
  height,
}: Pick<ReturnType<typeof useDataGrid<TData>>, 'table'> & {
  top: number;
  height: number;
}) {
  return (
    <div
      aria-hidden="true"
      data-slot="data-grid-loading-row"
      className="absolute flex w-full"
      style={{ height: `${height}px`, transform: `translateY(${top}px)` }}
    >
      {dataGridColumnLayout
        .getColumnsInScreenOrder(table)
        .filter((column) => !column.columnDef.meta?.hideCells)
        .map((column) => (
          <div
            key={column.id}
            className={cn(
              'flex shrink-0 items-center border-b bg-gray-1 px-2',
              {
                'border-e': column.id !== 'select',
              },
            )}
            style={{ width: dataGridColumnLayout.getColumnSizeVar(column.id) }}
          >
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
    </div>
  );
}
