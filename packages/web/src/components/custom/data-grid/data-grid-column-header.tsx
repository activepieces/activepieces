'use client';

import {
  type Column,
  type Header,
  type ReactTable,
  type RowData,
  type SortDirection,
  Subscribe,
  type Table,
} from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeOffIcon,
  XIcon,
} from 'lucide-react';
import * as React from 'react';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import {
  getColumnFitSize,
  getColumnLabel,
  getColumnVariantLabel,
  getIsEventOnScrollbar,
} from '@/components/custom/data-grid/lib/data-grid-utils';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface DataGridColumnHeaderProps<TData extends RowData, TValue>
  extends React.ComponentProps<typeof DropdownMenuTrigger> {
  table: ReactTable<DataGridFeatures, TData, unknown>;
  header: Header<DataGridFeatures, TData, TValue>;
}

export function DataGridColumnHeader<TData extends RowData, TValue>(
  props: DataGridColumnHeaderProps<TData, TValue>,
) {
  return (
    <Subscribe
      source={props.table.atoms.columnResizing}
      selector={(columnResizing) => columnResizing.isResizingColumn}
    >
      {(resizingColumnId) => (
        <DataGridColumnHeaderContent
          {...props}
          resizingColumnId={resizingColumnId}
        />
      )}
    </Subscribe>
  );
}

function DataGridColumnHeaderContent<TData extends RowData, TValue>({
  table,
  header,
  resizingColumnId,
  onPointerDown,
  className,
  ...props
}: DataGridColumnHeaderProps<TData, TValue> & {
  resizingColumnId: string | false;
}) {
  const column = header.column;
  const isAnyColumnResizing = resizingColumnId !== false;
  const label = getColumnLabel(column);

  const meta = column.columnDef.meta;
  const columnVariant = getColumnVariantLabel(meta);
  const ColumnIcon = meta?.icon ?? columnVariant?.icon;
  const canDrag = column.getCanOrder();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const [dropSide, setDropSide] = React.useState<DropSide | null>(null);

  const onDragStart = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      event.dataTransfer.setData(COLUMN_DRAG_TYPE, column.id);
      event.dataTransfer.effectAllowed = 'move';
      setIsMenuOpen(false);
      setIsDragging(true);
    },
    [column.id],
  );

  const onDragOver = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      if (!canDrag || !event.dataTransfer.types.includes(COLUMN_DRAG_TYPE)) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (isDragging) {
        return;
      }
      const { left, width } = event.currentTarget.getBoundingClientRect();
      setDropSide(
        event.clientX < left + width / 2 ? DropSide.BEFORE : DropSide.AFTER,
      );
    },
    [canDrag, isDragging],
  );

  const onDragLeave = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      if (
        event.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      ) {
        return;
      }
      setDropSide(null);
    },
    [],
  );

  const onDrop = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      setDropSide(null);
      const draggedColumnId = event.dataTransfer.getData(COLUMN_DRAG_TYPE);
      if (!draggedColumnId || draggedColumnId === column.id || !dropSide) {
        return;
      }
      event.preventDefault();
      table.setColumnOrder((previous) =>
        moveColumnTo({
          columnIds: getOrderedLeafColumnIds({ table, previous }),
          draggedColumnId,
          targetColumnId: column.id,
          side: dropSide,
        }),
      );
    },
    [table, column.id, dropSide],
  );

  const onTriggerPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(event);
      if (event.defaultPrevented) return;

      if (getIsEventOnScrollbar(event)) {
        event.preventDefault();
        return;
      }
    },
    [onPointerDown],
  );

  const onTriggerClick = React.useCallback(() => {
    table.selectColumnCells(column.id);
    setIsMenuOpen((open) => !open);
  }, [table, column.id]);

  return (
    <>
      <DropdownMenu
        modal={false}
        open={isMenuOpen}
        onOpenChange={setIsMenuOpen}
      >
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="pointer-events-none absolute inset-0" />
        </DropdownMenuTrigger>
        <button
          type="button"
          tabIndex={-1}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          draggable={canDrag}
          onDragStart={onDragStart}
          onDragEnd={() => setIsDragging(false)}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={cn(
            'relative flex size-full items-center justify-between gap-2 p-2 text-sm outline-none hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 focus-visible:ring-inset [&_svg]:size-4',
            isMenuOpen && 'bg-gray-3',
            isAnyColumnResizing && 'pointer-events-none',
            isDragging && 'opacity-50',
            dropSide &&
              'before:absolute before:inset-y-0 before:w-0.5 before:bg-accent-9',
            dropSide === DropSide.BEFORE && 'before:left-0',
            dropSide === DropSide.AFTER && 'before:right-0',
            className,
          )}
          onPointerDown={onTriggerPointerDown}
          onClick={onTriggerClick}
          {...props}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {ColumnIcon &&
              (columnVariant ? (
                <Tooltip delayDuration={100}>
                  <TooltipTrigger asChild>
                    <ColumnIcon className="size-3.5 shrink-0 text-gray-11" />
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    <p>{columnVariant.label}</p>
                  </TooltipContent>
                </Tooltip>
              ) : (
                <ColumnIcon className="size-3.5 shrink-0 text-gray-11" />
              ))}
            <span className="truncate">{label}</span>
          </div>
          <ChevronDownIcon className="shrink-0 text-gray-11" />
        </button>
        <DropdownMenuContent align="start" sideOffset={1} className="w-60">
          <DataGridColumnMenuItems column={column} />
        </DropdownMenuContent>
      </DropdownMenu>
      {header.column.getCanResize() && (
        <DataGridColumnResizer
          table={table}
          header={header}
          label={label}
          isResizing={resizingColumnId === column.id}
        />
      )}
    </>
  );
}

interface DataGridColumnMenuItemsProps<TData extends RowData, TValue> {
  column: Column<DataGridFeatures, TData, TValue>;
}

function DataGridColumnMenuItems<TData extends RowData, TValue>({
  column,
}: DataGridColumnMenuItemsProps<TData, TValue>) {
  const { table } = column;
  const canSort = column.getCanSort();
  const canOrder = column.getCanOrder();
  const sortDirection = column.getIsSorted();

  const isRtl = table.options.dir === 'rtl';
  const leftStep = isRtl ? 1 : -1;

  function onSortingChange(direction: SortDirection) {
    table.setSorting((prev) => {
      const sort = { id: column.id, desc: direction === 'desc' };
      if (!column.getCanMultiSort()) return [sort];
      return [sort, ...prev.filter((item) => item.id !== column.id)].slice(
        0,
        table.options.maxMultiSortColCount,
      );
    });
  }

  return (
    <>
      {canSort && (
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem
            className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&_svg]:text-gray-11 [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2"
            checked={sortDirection === 'asc'}
            onSelect={() => onSortingChange('asc')}
          >
            <ChevronUpIcon />
            {t('Sort ascending')}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&_svg]:text-gray-11 [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2"
            checked={sortDirection === 'desc'}
            onSelect={() => onSortingChange('desc')}
          >
            <ChevronDownIcon />
            {t('Sort descending')}
          </DropdownMenuCheckboxItem>
          {sortDirection && (
            <DropdownMenuItem
              className="[&_svg]:text-gray-11"
              onSelect={() => column.clearSorting()}
            >
              <XIcon />
              {t('Remove sort')}
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      )}
      {canOrder && (
        <>
          {canSort && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="[&_svg]:text-gray-11"
              disabled={!column.getCanMove(leftStep)}
              onSelect={() => column.move(leftStep)}
            >
              <ArrowLeftIcon />
              {t('Move left')}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="[&_svg]:text-gray-11"
              disabled={!column.getCanMove(-leftStep)}
              onSelect={() => column.move(-leftStep)}
            >
              <ArrowRightIcon />
              {t('Move right')}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
      {column.getCanHide() && (
        <>
          {(canSort || canOrder) && <DropdownMenuSeparator />}
          <DropdownMenuItem
            className="[&_svg]:text-gray-11"
            onSelect={() => column.toggleVisibility(false)}
          >
            <EyeOffIcon />
            {t('Hide column')}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

interface DataGridColumnResizerProps<TData extends RowData, TValue>
  extends DataGridColumnHeaderProps<TData, TValue> {
  label: string;
  isResizing: boolean;
}

const DataGridColumnResizer = React.memo(
  DataGridColumnResizerImpl,
  (prev, next) =>
    prev.isResizing === next.isResizing && prev.label === next.label,
) as typeof DataGridColumnResizerImpl;

function DataGridColumnResizerImpl<TData extends RowData, TValue>({
  table,
  header,
  label,
  isResizing,
}: DataGridColumnResizerProps<TData, TValue>) {
  const defaultColumnDef = table.getDefaultColumnDef();
  const minSize =
    header.column.columnDef.minSize ?? defaultColumnDef.minSize ?? 0;
  const maxSize =
    header.column.columnDef.maxSize ??
    defaultColumnDef.maxSize ??
    Number.POSITIVE_INFINITY;

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [],
  );

  const onResizeStart = React.useCallback(
    (
      event:
        | React.MouseEvent<HTMLDivElement>
        | React.TouchEvent<HTMLDivElement>,
    ) => {
      if (event.type === 'mousedown') event.preventDefault();
      if (table.getEditingCell()) {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        table.stopEditing();
      }
      header.getResizeHandler()(event);
    },
    [header, table],
  );

  const onDoubleClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const column = header.column;
      const gridElement =
        event.currentTarget.closest<HTMLElement>('[role="grid"]');
      const fitSize = gridElement
        ? getColumnFitSize({
            gridElement,
            columnId: column.id,
            minSize,
            maxSize,
          })
        : null;

      if (fitSize === null) {
        column.resetSize();
        return;
      }

      table.setColumnSizing((prev) => ({ ...prev, [column.id]: fitSize }));
    },
    [header.column, table, minSize, maxSize],
  );

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      aria-valuenow={header.column.getSize()}
      aria-valuemin={minSize}
      aria-valuemax={Number.isFinite(maxSize) ? maxSize : undefined}
      tabIndex={-1}
      className={cn(
        "absolute top-0 h-full w-0.5 cursor-ew-resize touch-none bg-gray-6 transition-opacity select-none after:absolute after:inset-y-0 after:content-[''] hover:bg-accent-9 focus:bg-accent-9 focus:outline-none",
        '-inset-e-px after:-inset-x-2',
        isResizing ? 'z-30 bg-accent-9' : 'z-10 opacity-0 hover:opacity-100',
      )}
      onPointerDown={onPointerDown}
      onMouseDown={onResizeStart}
      onTouchStart={onResizeStart}
      onDoubleClick={onDoubleClick}
    />
  );
}

function getOrderedLeafColumnIds<TData extends RowData>({
  table,
  previous,
}: {
  table: Table<DataGridFeatures, TData>;
  previous: string[];
}): string[] {
  const leafColumnIds = table.getAllLeafColumns().map(({ id }) => id);
  return [
    ...previous.filter((id) => leafColumnIds.includes(id)),
    ...leafColumnIds.filter((id) => !previous.includes(id)),
  ];
}

function moveColumnTo({
  columnIds,
  draggedColumnId,
  targetColumnId,
  side,
}: {
  columnIds: string[];
  draggedColumnId: string;
  targetColumnId: string;
  side: DropSide;
}): string[] {
  const others = columnIds.filter((id) => id !== draggedColumnId);
  const insertIndex =
    others.indexOf(targetColumnId) + (side === DropSide.AFTER ? 1 : 0);
  return [
    ...others.slice(0, insertIndex),
    draggedColumnId,
    ...others.slice(insertIndex),
  ];
}

enum DropSide {
  BEFORE = 'BEFORE',
  AFTER = 'AFTER',
}

const COLUMN_DRAG_TYPE = 'application/x-data-grid-column';
