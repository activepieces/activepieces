"use client";

import {
  type Column,
  type Header,
  type ReactTable,
  type RowData,
  type SortDirection,
  Subscribe,
  type Table,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import * as React from "react";

import type { DataGridFeatures } from "@/components/custom/data-grid/lib/data-grid-features";

import { getBadgeListWidth } from "@/components/custom/data-grid/hooks/use-badge-overflow";
import {
  getColumnFitSize,
  getColumnLabel,
  getColumnVariantLabel,
  getIsEventOnScrollbar,
  getIsFileCellData,
} from "@/components/custom/data-grid/lib/data-grid-utils";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon, ChevronUpIcon, EyeOffIcon, PinIcon, PinOffIcon, XIcon } from "lucide-react";

interface DataGridColumnHeaderProps<
  TData extends RowData,
  TValue,
> extends React.ComponentProps<typeof DropdownMenuTrigger> {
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

  const onTriggerPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(event);
      if (event.defaultPrevented) return;

      if (getIsEventOnScrollbar(event)) {
        event.preventDefault();
        return;
      }

      if (event.button !== 0) return;
      table.selectColumnCells(column.id);
    },
    [table, column.id, onPointerDown],
  );

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          tabIndex={-1}
          className={cn(
            "flex size-full items-center justify-between gap-2 p-2 text-sm outline-none hover:bg-accent/40 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-[state=open]:bg-accent/40 [&_svg]:size-4",
            isAnyColumnResizing && "pointer-events-none",
            className,
          )}
          onPointerDown={onTriggerPointerDown}
          {...props}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {ColumnIcon &&
              (columnVariant ? (
                <Tooltip delayDuration={100}>
                  <TooltipTrigger asChild>
                    <ColumnIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    <p>{columnVariant.label}</p>
                  </TooltipContent>
                </Tooltip>
              ) : (
                <ColumnIcon className="size-3.5 shrink-0 text-muted-foreground" />
              ))}
            <span className="truncate">{label}</span>
          </div>
          <ChevronDownIcon className="shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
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
          isNextColumnPinned={getIsNextColumnPinned(header)}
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
  const canPin = column.getCanPin();
  const canOrder = column.getCanOrder();
  const sortDirection = column.getIsSorted();
  const pinnedPosition = column.getIsPinned();

  const isRtl = table.options.dir === "rtl";
  const leftStep = isRtl ? 1 : -1;
  const leftPosition = isRtl ? "end" : "start";
  const rightPosition = isRtl ? "start" : "end";

  function onSortingChange(direction: SortDirection) {
    table.setSorting((prev) => {
      const sort = { id: column.id, desc: direction === "desc" };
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
            className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&_svg]:text-muted-foreground [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2"
            checked={sortDirection === "asc"}
            onSelect={() => onSortingChange("asc")}
          >
            <ChevronUpIcon />
            Sort ascending
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            className="relative ltr:pr-8 ltr:pl-2 rtl:pr-2 rtl:pl-8 [&_svg]:text-muted-foreground [&>span:first-child]:ltr:right-2 [&>span:first-child]:ltr:left-auto [&>span:first-child]:rtl:right-auto [&>span:first-child]:rtl:left-2"
            checked={sortDirection === "desc"}
            onSelect={() => onSortingChange("desc")}
          >
            <ChevronDownIcon />
            Sort descending
          </DropdownMenuCheckboxItem>
          {sortDirection && (
            <DropdownMenuItem
              className="[&_svg]:text-muted-foreground"
              onSelect={() => column.clearSorting()}
            >
              <XIcon />
              Remove sort
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      )}
      {canPin && (
        <>
          {canSort && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            {(
              [
                ["left", leftPosition],
                ["right", rightPosition],
              ] as const
            ).map(([side, position]) => {
              const isPinned = pinnedPosition === position;

              return (
                <DropdownMenuItem
                  key={side}
                  className="[&_svg]:text-muted-foreground"
                  onSelect={() => column.pin(isPinned ? false : position)}
                >
                  {isPinned ? (
                    <PinOffIcon />
                  ) : (
                    <PinIcon />
                  )}
                  {isPinned ? `Unpin from ${side}` : `Pin to ${side}`}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </>
      )}
      {canOrder && (
        <>
          {(canSort || canPin) && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="[&_svg]:text-muted-foreground"
              disabled={!column.getCanMove(leftStep)}
              onSelect={() => column.move(leftStep)}
            >
              <ArrowLeftIcon />
              Move left
            </DropdownMenuItem>
            <DropdownMenuItem
              className="[&_svg]:text-muted-foreground"
              disabled={!column.getCanMove(-leftStep)}
              onSelect={() => column.move(-leftStep)}
            >
              <ArrowRightIcon />
              Move right
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
      {column.getCanHide() && (
        <>
          {(canSort || canPin || canOrder) && <DropdownMenuSeparator />}
          <DropdownMenuItem
            className="[&_svg]:text-muted-foreground"
            onSelect={() => column.toggleVisibility(false)}
          >
            <EyeOffIcon />
            Hide column
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

interface DataGridColumnResizerProps<
  TData extends RowData,
  TValue,
> extends DataGridColumnHeaderProps<TData, TValue> {
  label: string;
  isResizing: boolean;
  isNextColumnPinned: boolean;
}

const DataGridColumnResizer = React.memo(
  DataGridColumnResizerImpl,
  (prev, next) =>
    prev.isResizing === next.isResizing &&
    prev.isNextColumnPinned === next.isNextColumnPinned &&
    prev.label === next.label,
) as typeof DataGridColumnResizerImpl;

function DataGridColumnResizerImpl<TData extends RowData, TValue>({
  table,
  header,
  label,
  isResizing,
  isNextColumnPinned,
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
      if (event.type === "mousedown") event.preventDefault();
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
            wrapperContentSize: getBadgeColumnContentSize(column, table),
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
        "absolute top-0 h-full w-0.5 cursor-ew-resize touch-none bg-border transition-opacity select-none after:absolute after:inset-y-0 after:content-[''] hover:bg-primary focus:bg-primary focus:outline-none",
        isNextColumnPinned
          ? "inset-e-0 after:-inset-s-4 after:inset-e-0"
          : "-inset-e-px after:-inset-x-2",
        isResizing ? "z-30 bg-primary" : "z-10 opacity-0 hover:opacity-100",
      )}
      onPointerDown={onPointerDown}
      onMouseDown={onResizeStart}
      onTouchStart={onResizeStart}
      onDoubleClick={onDoubleClick}
    />
  );
}

function getBadgeColumnContentSize<TData extends RowData, TValue>(
  column: Column<DataGridFeatures, TData, TValue>,
  table: Table<DataGridFeatures, TData>,
): number {
  const meta = column.columnDef.meta;
  if (meta?.variant !== "multi-select" && meta?.variant !== "file") {
    return 0;
  }

  const labelByValue = new Map(
    meta.variant === "multi-select"
      ? meta.options.map((option) => [option.value, option.label])
      : [],
  );

  let contentSize = 0;
  for (const row of table.getRowModel().rows) {
    const value = row.getValue(column.id);
    if (!Array.isArray(value)) continue;

    const rowContentSize =
      meta.variant === "multi-select"
        ? getBadgeListWidth({
            items: value
              .filter((item): item is string => typeof item === "string")
              .map((item) => labelByValue.get(item) ?? item)
              .filter(Boolean),
            getLabel: (label) => label,
          })
        : getBadgeListWidth({
            items: value.filter(getIsFileCellData),
            getLabel: (file) => file.name,
            cacheKeyPrefix: "file",
            iconSize: 12,
            maxWidth: 100,
          });
    contentSize = Math.max(contentSize, rowContentSize);
  }

  return contentSize;
}

function getIsNextColumnPinned<TData extends RowData, TValue>(
  header: Header<DataGridFeatures, TData, TValue>,
) {
  return !!header.headerGroup?.headers[header.index + 1]?.column.getIsPinned();
}
