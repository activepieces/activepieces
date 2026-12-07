'use client';

import {
  flexRender,
  type HeaderGroup,
  type RowData,
  type TableState,
} from '@tanstack/react-table';
import * as React from 'react';

import { DataGridColumnHeader } from '@/components/custom/data-grid/data-grid-column-header';
import type { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { OnScreenColumns } from '@/components/custom/data-grid/lib/data-grid-types';
import { cn } from '@/lib/utils';

interface DataGridHeaderProps<TData extends RowData>
  extends Pick<ReturnType<typeof useDataGrid<TData>>, 'table' | 'headerRef'> {
  headerGroups: HeaderGroup<DataGridFeatures, TData>[];
  onScreenColumns: OnScreenColumns | null;
}

export const DataGridHeader = React.memo(
  DataGridHeaderImpl,
  (prev, next) =>
    prev.table.atoms === next.table.atoms &&
    prev.headerGroups === next.headerGroups &&
    prev.onScreenColumns === next.onScreenColumns &&
    prev.headerRef === next.headerRef,
) as typeof DataGridHeaderImpl;

function DataGridHeaderImpl<TData extends RowData>({
  table,
  headerRef,
  headerGroups,
  onScreenColumns,
}: DataGridHeaderProps<TData>) {
  return (
    <table.Subscribe selector={selectHeaderState}>
      {({ sorting }) => (
        <div
          role="rowgroup"
          data-slot="data-grid-header"
          ref={headerRef}
          className="sticky top-0 z-30 grid border-b bg-gray-1"
        >
          {headerGroups.map((headerGroup, rowIndex) => (
            <div
              key={headerGroup.id}
              role="row"
              aria-rowindex={rowIndex + 1}
              data-slot="data-grid-header-row"
              tabIndex={-1}
              className="flex w-full overflow-x-clip"
            >
              {dataGridColumnLayout
                .getOnScreenColumnsWithSpacers(
                  headerGroup.headers,
                  onScreenColumns,
                )
                .map((entry) => {
                  if (entry.type === 'spacer') {
                    return (
                      <div
                        key={entry.key}
                        aria-hidden="true"
                        className="shrink-0"
                        style={{ width: entry.size }}
                      />
                    );
                  }

                  const { item: header, colIndex: columnIndex } = entry;
                  const primarySort =
                    sorting[0]?.id === header.column.id ? sorting[0] : null;

                  const isLastColumn =
                    columnIndex === headerGroup.headers.length - 1;

                  const cornerClassName = cn(
                    rowIndex === 0 && {
                      'rounded-ss-[calc(var(--radius-md)-1px)]':
                        columnIndex === 0,
                      'rounded-se-[calc(var(--radius-md)-1px)]': isLastColumn,
                    },
                  );

                  return (
                    <div
                      key={header.id}
                      role="columnheader"
                      aria-colindex={columnIndex + 1}
                      aria-sort={
                        primarySort
                          ? primarySort.desc
                            ? 'descending'
                            : 'ascending'
                          : undefined
                      }
                      data-slot="data-grid-header-cell"
                      data-column-id={header.column.id}
                      tabIndex={-1}
                      onMouseDown={onHeaderCellMouseDown}
                      className={cn('group/header relative', {
                        'border-e':
                          header.column.id !== 'select' && !isLastColumn,
                      })}
                      style={{
                        ...dataGridColumnLayout.getColumnHeaderStyle(
                          dataGridColumnLayout.getPinnedLayout(header.column),
                        ),
                        width: dataGridColumnLayout.getHeaderSizeVar(header.id),
                      }}
                    >
                      {header.isPlaceholder ? null : header.column.columnDef
                          .header !== undefined &&
                        typeof header.column.columnDef.header !== 'string' ? (
                        <div
                          className={cn(
                            'size-full px-3 py-1.5',
                            cornerClassName,
                          )}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </div>
                      ) : (
                        <DataGridColumnHeader
                          table={table}
                          header={header}
                          className={cornerClassName}
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      )}
    </table.Subscribe>
  );
}

function selectHeaderState(state: TableState<DataGridFeatures>) {
  return {
    sorting: state.sorting,
    columnVisibility: state.columnVisibility,
    columnPinning: state.columnPinning,
    columnOrder: state.columnOrder,
    columnSizing: state.columnSizing,
    columnResizing: state.columnResizing,
  };
}

function onHeaderCellMouseDown(event: React.MouseEvent<HTMLDivElement>) {
  if (!event.currentTarget.querySelector('button, input, a[href]')) {
    event.preventDefault();
  }
}
