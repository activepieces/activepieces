'use client';

import { apId, isNil, SeekPage } from '@activepieces/core-utils';
import {
  CellContext,
  ColumnDef as TanstackColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  HeaderContext,
  RowData,
  SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDeepCompareEffect } from 'react-use';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

import { DataFetchErrorState } from '../data-fetch-error-state';
import { ListMessage } from '../list-message';

import { DataTableBulkActions } from './data-table-bulk-actions';
import { DataTableColumnHeader } from './data-table-column-header';
import { DataTableFilter, DataTableFilterProps } from './data-table-filter';
import { dataTableFilterUtils } from './data-table-filter-utils';
import { DataTableSkeleton } from './data-table-skeleton';
import { DataTableToolbar } from './data-table-toolbar';

export type DataWithId = {
  id?: string;
};
export type RowDataWithActions<TData extends DataWithId> = TData & {
  delete: () => void;
  update: (payload: Partial<TData>) => void;
};

export const CURSOR_QUERY_PARAM = 'cursor';
export const LIMIT_QUERY_PARAM = 'limit';

type DataTableAction<TData extends DataWithId> = (
  row: RowDataWithActions<TData>,
) => React.ReactNode;

type ColumnDef<TData, TValue> = TanstackColumnDef<TData, TValue> & {
  notClickable?: boolean;
};

interface DataTableProps<
  TData extends DataWithId,
  TValue,
  Keys extends string,
> {
  columns: ColumnDef<RowDataWithActions<TData>, TValue>[];
  page: SeekPage<TData> | undefined;
  onRowClick?: (
    row: RowDataWithActions<TData>,
    newWindow: boolean,
    e: React.MouseEvent<HTMLTableRowElement, MouseEvent>,
  ) => void;
  isLoading: boolean;
  isError: boolean;
  errorStateEntity: string;
  onRetry?: () => void;
  filters?: DataTableFilters<Keys>[];
  customFilters?: React.ReactNode[];
  onSelectedRowsChange?: (rows: RowDataWithActions<TData>[]) => void;
  actions?: DataTableAction<TData>[];
  hidePagination?: boolean;
  bulkActions?: BulkAction<TData>[];
  toolbarButtons?: React.ReactNode[];
  emptyStateTextTitle: string;
  emptyStateTextDescription: string;
  emptyStateIcon: React.ReactNode;
  emptyStateAction?: React.ReactNode;
  selectColumn?: boolean;
  initialSorting?: SortingState;
  clientPagination?: boolean;
  clientFiltering?: boolean;
  getRowClassName?: (row: RowDataWithActions<TData>, index: number) => string;
  getRowId?: (row: TData) => string;
  isRowSelectionDisabled?: (row: RowDataWithActions<TData>) => boolean;
  virtualizeRows?: boolean;
  bordered?: boolean;
  frameClassName?: string;
  toolbarClassName?: string;
  syncPagingWithPage?: boolean;
  firstPageCursor?: string;
}

export type DataTableFilters<Keys extends string> = DataTableFilterProps & {
  accessorKey: Keys;
};

export type BulkAction<TData extends DataWithId> = {
  render: (
    selectedRows: RowDataWithActions<TData>[],
    resetSelection: (keepIds?: string[]) => void,
  ) => React.ReactNode;
};

export function DataTable<
  TData extends DataWithId,
  TValue,
  Keys extends string,
>({
  columns: columnsInitial,
  page,
  onRowClick,
  getRowId,
  filters = [],
  actions = [],
  isLoading,
  isError,
  errorStateEntity,
  onRetry,
  onSelectedRowsChange,
  hidePagination,
  bulkActions = [],
  toolbarButtons,
  emptyStateTextTitle,
  emptyStateTextDescription,
  emptyStateIcon,
  emptyStateAction,
  customFilters,
  selectColumn = false,
  initialSorting = [],
  clientPagination = false,
  clientFiltering = false,
  bordered = false,
  frameClassName,
  toolbarClassName,
  getRowClassName,
  isRowSelectionDisabled,
  virtualizeRows = false,
  syncPagingWithPage = false,
  firstPageCursor,
}: DataTableProps<TData, TValue, Keys>) {
  const hasActions = actions.length > 0;
  const columns = useMemo(() => {
    const columnsWithSelect = selectColumn
      ? [selectColumnDef<TData, TValue>(), ...columnsInitial]
      : columnsInitial;
    return hasActions
      ? [...columnsWithSelect, actionsColumnDef<TData, TValue>()]
      : columnsWithSelect;
  }, [columnsInitial, selectColumn, hasActions]);

  const columnVisibility = columnsInitial.reduce((acc, column) => {
    if (column.enableHiding && 'accessorKey' in column) {
      acc[column.accessorKey as string] = false;
    }
    return acc;
  }, {} as Record<string, boolean>);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlCursor = searchParams.get('cursor') || undefined;
  const startingCursor = urlCursor === firstPageCursor ? undefined : urlCursor;
  const urlLimit = searchParams.get('limit') || '10';
  const startingLimit =
    syncPagingWithPage && !PAGE_SIZE_OPTIONS.includes(Number(urlLimit))
      ? '10'
      : urlLimit;
  const [currentCursor, setCurrentCursor] = useState<string | undefined>(
    startingCursor,
  );
  const [lastUrlCursor, setLastUrlCursor] = useState(startingCursor);
  if (startingCursor !== lastUrlCursor) {
    setLastUrlCursor(startingCursor);
    setCurrentCursor(startingCursor);
  }
  const [storedNextPageCursor, setNextPageCursor] = useState<
    string | undefined
  >(page?.next ?? undefined);
  const [storedPreviousPageCursor, setPreviousPageCursor] = useState<
    string | undefined
  >(page?.previous ?? undefined);
  const nextPageCursor = syncPagingWithPage
    ? page?.next ?? undefined
    : storedNextPageCursor;
  const previousPageCursor = syncPagingWithPage
    ? page?.previous ?? undefined
    : storedPreviousPageCursor;

  const enrichPageData = (data: TData[]) => {
    return data.map((row, index) => ({
      ...row,
      delete: () => {
        setDeletedRows((prevDeletedRows) => [...prevDeletedRows, row]);
      },
      update: (payload: Partial<TData>) => {
        setTableData((prevData) => {
          const newData = [...prevData];
          newData[index] = { ...newData[index], ...payload };
          return newData;
        });
      },
    }));
  };

  const [deletedRows, setDeletedRows] = useState<TData[]>([]);
  const [tableData, setTableData] = useState<RowDataWithActions<TData>[]>(
    enrichPageData(page?.data ?? []),
  );

  useDeepCompareEffect(() => {
    setNextPageCursor(page?.next ?? undefined);
    setPreviousPageCursor(page?.previous ?? undefined);
    setTableData(enrichPageData(page?.data ?? []));
  }, [page?.data]);

  const table = useReactTable({
    data: tableData,
    columns,
    meta: { rowActions: actions },
    enableRowSelection: isRowSelectionDisabled
      ? (row) => !isRowSelectionDisabled(row.original)
      : undefined,
    manualPagination: virtualizeRows ? false : !clientPagination,
    manualFiltering: !clientFiltering,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(clientFiltering && { getFilteredRowModel: getFilteredRowModel() }),
    ...((clientPagination || virtualizeRows) && {
      getPaginationRowModel: getPaginationRowModel(),
    }),
    getRowId: getRowId ?? (() => apId()),
    initialState: {
      pagination: {
        pageSize: virtualizeRows
          ? tableData.length || 1000
          : parseInt(startingLimit),
      },
      columnVisibility,
      sorting: initialSorting,
    },
  });

  useEffect(() => {
    filters?.forEach((filter) => {
      const column = table.getColumn(filter.accessorKey);
      if (!column) return;
      if (filter.type === 'input') {
        const value = searchParams.get(filter.accessorKey);
        if (value) column.setFilterValue(value);
      } else {
        const values =
          filter.type === 'select'
            ? dataTableFilterUtils.getSelectedValues({
                searchParams,
                key: filter.accessorKey,
                allowedValues: filter.options.map((option) => option.value),
                defaultValues: filter.defaultValues,
              })
            : searchParams.getAll(filter.accessorKey);
        if (values.length) column.setFilterValue(values);
      }
    });
  }, []);

  const rowSelection = table.getState().rowSelection;
  const selectedRowOriginals = React.useMemo(
    () => table.getSelectedRowModel().rows.map((row) => row.original),
    [rowSelection, tableData],
  );
  useEffect(() => {
    if (syncPagingWithPage) {
      table.resetRowSelection();
    }
  }, [startingCursor]);
  useEffect(() => {
    onSelectedRowsChange?.(selectedRowOriginals);
  }, [selectedRowOriginals]);

  useEffect(() => {
    if (hidePagination) {
      return;
    }
    setSearchParams(
      (prev) => {
        const newParams = new URLSearchParams(prev);

        if (
          !isNil(currentCursor) &&
          currentCursor !== '' &&
          currentCursor !== firstPageCursor
        ) {
          newParams.set('cursor', currentCursor);
        } else {
          newParams.delete('cursor');
        }
        const pageSize = table.getState().pagination.pageSize;
        if (pageSize) {
          newParams.set('limit', `${pageSize}`);
        }
        return newParams;
      },
      { replace: true },
    );
  }, [currentCursor, table.getState().pagination.pageSize, hidePagination]);

  useEffect(() => {
    setTableData(
      tableData.filter(
        (row) => !deletedRows.some((deletedRow) => deletedRow.id === row.id),
      ),
    );
  }, [deletedRows]);

  // keepIds only survive a refetch if the caller passes getRowId; the default apId() gives rows new ids.
  const resetSelection = (keepIds: string[] = []) => {
    table.setRowSelection(
      Object.fromEntries(
        table
          .getCoreRowModel()
          .rows.filter((row) => keepIds.some((id) => id === row.original.id))
          .map((row) => [row.id, true]),
      ),
    );
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 53,
    overscan: 15,
    enabled: virtualizeRows,
  });

  const hasToolbar =
    filters.length > 0 ||
    (customFilters && customFilters.length > 0) ||
    (toolbarButtons && toolbarButtons.length > 0);
  const showBulkBar = bulkActions.length > 0 && selectedRowOriginals.length > 0;
  const hasMorePages = clientPagination
    ? table.getPageCount() > 1
    : !isNil(nextPageCursor) || !isNil(previousPageCursor);

  return (
    <div
      className={cn(
        virtualizeRows ? 'flex flex-col flex-1 min-h-0' : undefined,
      )}
    >
      {showBulkBar ? (
        <DataTableBulkActions
          className={toolbarClassName ?? (bordered ? 'px-0' : undefined)}
          selectedRows={selectedRowOriginals}
          actions={bulkActions}
          resetSelection={resetSelection}
        />
      ) : (
        hasToolbar && (
          <DataTableToolbar
            className={toolbarClassName ?? (bordered ? 'px-0' : undefined)}
          >
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {filters &&
                  filters.map((filter) => (
                    <DataTableFilter
                      key={filter.accessorKey}
                      column={table.getColumn(filter.accessorKey)}
                      {...filter}
                    />
                  ))}
                {customFilters &&
                  customFilters.map((filter, idx) => (
                    <React.Fragment key={idx}>{filter}</React.Fragment>
                  ))}
              </div>
              {toolbarButtons && toolbarButtons.length > 0 && (
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {toolbarButtons.map((button, idx) => (
                    <React.Fragment key={idx}>{button}</React.Fragment>
                  ))}
                </div>
              )}
            </div>
          </DataTableToolbar>
        )
      )}

      <div
        ref={scrollContainerRef}
        className={cn(
          'mt-0',
          {
            'overflow-hidden': !virtualizeRows,
            'flex-1 min-h-0 overflow-auto': virtualizeRows,
          },
          bordered &&
            cn(
              'rounded-xl border [&_thead]:border-t-0 [&_tbody>tr:last-child]:border-b-0',
              frameClassName,
            ),
        )}
      >
        <Table
          className="table-fixed"
          containerClassName={cn(virtualizeRows && 'overflow-visible')}
        >
          <TableHeader
            className={cn(virtualizeRows && STICKY_HEADER_CLASS_NAME)}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const size = header.column.columnDef.size;
                  return (
                    <TableHead
                      key={header.id}
                      className={columnHideClass(header.column.columnDef)}
                      style={
                        size
                          ? { width: size, minWidth: size, maxWidth: size }
                          : undefined
                      }
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={visibleColumnCount}
                  className="h-24 text-center"
                >
                  <DataTableSkeleton />
                </TableCell>
              </TableRow>
            ) : rows.length ? (
              virtualizeRows ? (
                <>
                  {virtualizer.getVirtualItems().length > 0 && (
                    <tr>
                      <td
                        colSpan={visibleColumnCount}
                        style={{
                          height: virtualizer.getVirtualItems()[0].start,
                        }}
                      />
                    </tr>
                  )}
                  {virtualizer.getVirtualItems().map((virtualRow) => {
                    const row = rows[virtualRow.index];
                    const rowIndex = virtualRow.index;
                    return (
                      <TableRow
                        key={row.id}
                        data-index={virtualRow.index}
                        className={cn(
                          'cursor-pointer',
                          {
                            'hover:bg-transparent cursor-default':
                              isNil(onRowClick),
                          },
                          getRowClassName?.(row.original, rowIndex),
                        )}
                        onClick={(e) => {
                          const clickedCellIndex = (
                            e.target as HTMLElement
                          ).closest('td')?.cellIndex;
                          if (
                            clickedCellIndex !== undefined &&
                            columns[clickedCellIndex]?.notClickable
                          ) {
                            return;
                          }
                          onRowClick?.(row.original, e.ctrlKey || e.metaKey, e);
                        }}
                        onAuxClick={(e) => {
                          const clickedCellIndex = (
                            e.target as HTMLElement
                          ).closest('td')?.cellIndex;
                          if (
                            clickedCellIndex !== undefined &&
                            columns[clickedCellIndex]?.notClickable
                          ) {
                            return;
                          }
                          onRowClick?.(row.original, true, e);
                        }}
                        data-state={row.getIsSelected() && 'selected'}
                      >
                        {row.getVisibleCells().map((cell) => {
                          const size = cell.column.columnDef.size;
                          return (
                            <TableCell
                              key={cell.id}
                              className={columnHideClass(cell.column.columnDef)}
                              style={
                                size
                                  ? {
                                      width: size,
                                      minWidth: size,
                                      maxWidth: size,
                                    }
                                  : undefined
                              }
                            >
                              <div
                                className={cn('flex w-full items-center', {
                                  'justify-end': cell.column.id === 'actions',
                                  'justify-start': cell.column.id !== 'actions',
                                })}
                              >
                                <div
                                  className="w-full"
                                  onClick={(e) => {
                                    if (cell.column.id === 'select') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      return;
                                    }
                                  }}
                                >
                                  {flexRender(
                                    cell.column.columnDef.cell,
                                    cell.getContext(),
                                  )}
                                </div>
                              </div>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    );
                  })}
                  {virtualizer.getVirtualItems().length > 0 && (
                    <tr>
                      <td
                        colSpan={visibleColumnCount}
                        style={{
                          height:
                            virtualizer.getTotalSize() -
                            (virtualizer.getVirtualItems().at(-1)?.end ?? 0),
                        }}
                      />
                    </tr>
                  )}
                </>
              ) : (
                rows.map((row, rowIndex) => (
                  <TableRow
                    className={cn(
                      'cursor-pointer',
                      {
                        'hover:bg-transparent cursor-default':
                          isNil(onRowClick),
                      },
                      getRowClassName?.(row.original, rowIndex),
                    )}
                    onClick={(e) => {
                      const clickedCellIndex = (
                        e.target as HTMLElement
                      ).closest('td')?.cellIndex;
                      if (
                        clickedCellIndex !== undefined &&
                        columns[clickedCellIndex]?.notClickable
                      ) {
                        return;
                      }
                      onRowClick?.(row.original, e.ctrlKey || e.metaKey, e);
                    }}
                    onAuxClick={(e) => {
                      const clickedCellIndex = (
                        e.target as HTMLElement
                      ).closest('td')?.cellIndex;
                      if (
                        clickedCellIndex !== undefined &&
                        columns[clickedCellIndex]?.notClickable
                      ) {
                        return;
                      }
                      onRowClick?.(row.original, true, e);
                    }}
                    key={row.id}
                    data-state={row.getIsSelected() && 'selected'}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const size = cell.column.columnDef.size;
                      return (
                        <TableCell
                          key={cell.id}
                          className={columnHideClass(cell.column.columnDef)}
                          style={
                            size
                              ? {
                                  width: size,
                                  minWidth: size,
                                  maxWidth: size,
                                }
                              : undefined
                          }
                        >
                          <div
                            className={cn('flex w-full items-center', {
                              'justify-end': cell.column.id === 'actions',
                              'justify-start': cell.column.id !== 'actions',
                            })}
                          >
                            <div
                              className="w-full"
                              onClick={(e) => {
                                if (cell.column.id === 'select') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  return;
                                }
                              }}
                            >
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </div>
                          </div>
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))
              )
            ) : isError ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={visibleColumnCount}
                  className="h-[350px] text-center"
                >
                  <DataFetchErrorState
                    entity={errorStateEntity}
                    onRetry={onRetry}
                  />
                </TableCell>
              </TableRow>
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleColumnCount} className="p-0!">
                  <ListMessage
                    testId="data-table-empty-state"
                    icon={emptyStateIcon}
                    title={emptyStateTextTitle}
                    description={emptyStateTextDescription}
                    action={emptyStateAction}
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {!hidePagination && !virtualizeRows && hasMorePages && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-2 py-4 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-gray-11 whitespace-nowrap">
              {t('Rows per page')}
            </span>
            <Select
              value={`${table.getState().pagination.pageSize}`}
              onValueChange={(value) => {
                table.setPageSize(Number(value));
                if (!clientPagination) {
                  setCurrentCursor(undefined);
                }
              }}
            >
              <SelectTrigger size="sm" className="w-[70px]">
                <SelectValue
                  placeholder={table.getState().pagination.pageSize}
                />
              </SelectTrigger>
              <SelectContent side="top">
                {PAGE_SIZE_OPTIONS.map((pageSize) => (
                  <SelectItem key={pageSize} value={`${pageSize}`}>
                    {pageSize}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1"
              onClick={() => {
                if (clientPagination) {
                  table.previousPage();
                } else {
                  setCurrentCursor(previousPageCursor);
                }
              }}
              disabled={
                clientPagination
                  ? !table.getCanPreviousPage()
                  : !previousPageCursor
              }
            >
              <ChevronLeft className="h-4 w-4" />
              {t('Previous')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1"
              onClick={() => {
                if (clientPagination) {
                  table.nextPage();
                } else {
                  setCurrentCursor(nextPageCursor);
                }
              }}
              disabled={
                clientPagination ? !table.getCanNextPage() : !nextPageCursor
              }
            >
              {t('Next')}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const STICKY_HEADER_CLASS_NAME =
  'sticky top-0 z-10 bg-panel shadow-[inset_0_-1px_0_var(--gray-6)] [&>tr]:border-b-0';

export const PAGE_SIZE_OPTIONS = [10, 30, 50];

export type { DataTableProps };

function selectColumnDef<TData extends DataWithId, TValue>(): ColumnDef<
  RowDataWithActions<TData>,
  TValue
> {
  return {
    id: 'select',
    accessorKey: 'select',
    notClickable: true,
    size: 40,
    minSize: 40,
    maxSize: 40,
    header: SelectAllHeader,
    cell: SelectRowCell,
  };
}

function actionsColumnDef<TData extends DataWithId, TValue>(): ColumnDef<
  RowDataWithActions<TData>,
  TValue
> {
  return {
    accessorKey: '__actions',
    size: 60,
    minSize: 60,
    maxSize: 60,
    header: RowActionsHeader,
    cell: RowActionsCell,
  };
}

function SelectAllHeader<TData, TValue>({
  table,
}: HeaderContext<TData, TValue>) {
  return (
    <div className="flex items-center h-full">
      <Checkbox
        data-testid="data-table-select-all"
        aria-label={t('Select all')}
        checked={table.getIsAllPageRowsSelected()}
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
      />
    </div>
  );
}

function SelectRowCell<TData, TValue>({ row }: CellContext<TData, TValue>) {
  return (
    <div className="flex items-center h-full">
      <Checkbox
        aria-label={t('Select row')}
        checked={row.getIsSelected()}
        disabled={!row.getCanSelect()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
      />
    </div>
  );
}

function RowActionsHeader<TData, TValue>({
  column,
}: HeaderContext<TData, TValue>) {
  return <DataTableColumnHeader column={column} title="" />;
}

function RowActionsCell<TData, TValue>({
  row,
  table,
}: CellContext<TData, TValue>) {
  return (
    <div className="flex justify-end gap-4">
      {table.options.meta?.rowActions?.map((action, index) => (
        <React.Fragment key={index}>{action(row.original)}</React.Fragment>
      ))}
    </div>
  );
}

function columnHideClass<TData, TValue>(
  column: TanstackColumnDef<TData, TValue>,
): string | undefined {
  const hideBelow = column.meta?.hideBelow;
  return hideBelow ? HIDE_BELOW_CLASS[hideBelow] : undefined;
}

const HIDE_BELOW_CLASS: Record<ColumnHideBelow, string> = {
  '3xl': '@max-3xl/page:hidden',
  '4xl': '@max-4xl/page:hidden',
  '5xl': '@max-5xl/page:hidden',
  '6xl': '@max-6xl/page:hidden',
};

export type ColumnHideBelow = '3xl' | '4xl' | '5xl' | '6xl';

declare module '@tanstack/react-table' {
  interface TableMeta<TData extends RowData> {
    rowActions?: ((row: TData) => React.ReactNode)[];
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    hideBelow?: ColumnHideBelow;
  }
}
