import type {
  CellSelectionBounds,
  CellSelectionState,
  Column,
  ColumnPinningPosition,
  RowData,
  Table,
} from "@tanstack/react-table";
import type * as React from "react";

import {
  BaselineIcon,
  CalendarIcon,
  CheckSquareIcon,
  File,
  FileArchive,
  FileAudio,
  FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  HashIcon,
  LinkIcon,
  ListChecksIcon,
  ListIcon,
  Presentation,
  TextInitialIcon,
  ToggleRightIcon,
} from "lucide-react";

import type { DataGridFeatures } from "@/components/custom/data-grid/lib/data-grid-features";
import type {
  CellPosition,
  ColumnValueReader,
  ColumnVariantOptions,
  ColumnWindow,
  DataGridColumnMeta,
  FileCellData,
  RowHeightValue,
} from "@/components/custom/data-grid/lib/data-grid-types";

const DOMAIN_REGEX = /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}.*)?$/;
const UNSAFE_PROTOCOL_REGEX = /^(javascript|data|vbscript|file):/i;

const TRUTHY_BOOLEANS = new Set(["true", "1", "yes", "checked"]);
const VALID_BOOLEANS = new Set([
  "true",
  "false",
  "1",
  "0",
  "yes",
  "no",
  "checked",
  "unchecked",
]);

const CELL_KEY_SEPARATOR = "\u001f";
const SCROLLBAR_HITBOX_SIZE = 16;

const ROW_HEIGHTS: Record<RowHeightValue, number> = {
  short: 36,
  medium: 56,
  tall: 76,
  "extra-tall": 96,
};
const LINE_COUNTS: Record<RowHeightValue, number> = {
  short: 1,
  medium: 2,
  tall: 3,
  "extra-tall": 4,
};

export function stringifyUnknown(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

export function getIsFileCellData(item: unknown): item is FileCellData {
  return (
    !!item &&
    typeof item === "object" &&
    "id" in item &&
    "name" in item &&
    "size" in item &&
    "type" in item
  );
}

export function getTextCellValue(value: unknown): string {
  return stringifyUnknown(value);
}

export function getNumberCellValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

let defaultNumberFormat: Intl.NumberFormat | null = null;
const numberFormatCache = new WeakMap<
  Intl.NumberFormatOptions,
  Intl.NumberFormat
>();

export function formatNumberForDisplay(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  if (!options) {
    defaultNumberFormat ??= new Intl.NumberFormat();
    return defaultNumberFormat.format(value);
  }
  let formatter = numberFormatCache.get(options);
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, options);
    numberFormatCache.set(options, formatter);
  }
  return formatter.format(value);
}

export function getBooleanCellValue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    return TRUTHY_BOOLEANS.has(value.toLowerCase());
  }
  return value === 1;
}

export function getDateCellValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDateToString(value);
  }
  return "";
}

export function getOptionCellValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function getOptionsCellValue(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function getFilesCellValue(value: unknown): FileCellData[] {
  return Array.isArray(value) ? value.filter(getIsFileCellData) : [];
}

export function getEmptyCellValue(
  meta: DataGridColumnMeta | undefined,
): unknown {
  if (meta?.emptyValue !== undefined) return meta.emptyValue;
  if (meta?.editor && !meta.variant) return null;
  const variant = meta?.variant;
  if (variant === "multi-select" || variant === "file") return [];
  if (variant === "number" || variant === "date" || variant === "select") {
    return null;
  }
  if (variant === "boolean") return false;
  return "";
}

export function serializeCellValue(
  value: unknown,
  meta: DataGridColumnMeta | undefined,
): string {
  if (meta?.formatValue) return meta.formatValue(value);
  const variant = meta?.variant;
  if (variant === "file" || variant === "multi-select") {
    return value ? JSON.stringify(value) : "";
  }
  return stringifyUnknown(value);
}

export function parsePastedCellValue(
  text: string,
  meta: DataGridColumnMeta | undefined,
): { value: unknown } | null {
  if (meta?.parseValue) {
    const value = meta.parseValue(text);
    return value === undefined ? null : { value };
  }
  if (meta?.editor && !meta.variant) return null;

  switch (meta?.variant) {
    case "number": {
      if (!text) return { value: null };
      const num = Number.parseFloat(text);
      return Number.isNaN(num) ? null : { value: num };
    }
    case "boolean": {
      if (!text) return { value: false };
      const lower = text.toLowerCase();
      return VALID_BOOLEANS.has(lower)
        ? { value: TRUTHY_BOOLEANS.has(lower) }
        : null;
    }
    case "date": {
      if (!text) return { value: null };
      const date = new Date(text);
      return Number.isNaN(date.getTime()) ? null : { value: date };
    }
    case "select": {
      if (!text) return { value: null };
      const matched = matchSelectOption(text, meta.options);
      return matched ? { value: matched } : null;
    }
    case "multi-select": {
      const values = parseMultiSelectValues(text);
      const validated = values.flatMap((item) => {
        const matched = matchSelectOption(item, meta.options);
        return matched ? [matched] : [];
      });
      return values.length > 0 && validated.length === 0
        ? null
        : { value: validated };
    }
    case "file": {
      if (!text) return { value: [] };
      try {
        const parsed: unknown = JSON.parse(text);
        if (!Array.isArray(parsed)) return null;
        const validFiles = parsed.filter(getIsFileCellData);
        return parsed.length > 0 && validFiles.length === 0
          ? null
          : { value: validFiles };
      } catch {
        return null;
      }
    }
    case "url": {
      if (!text) return { value: "" };
      if (text[0] === "[" || text[0] === "{") return null;
      try {
        new URL(text);
        return { value: text };
      } catch {
        return DOMAIN_REGEX.test(text) ? { value: text } : null;
      }
    }
    default:
      return { value: text ? parseTextValue(text) : "" };
  }
}

export function parseTsv(
  text: string,
  fallbackColumnCount: number,
): string[][] {
  if (text.startsWith('"') || text.includes('\t"')) {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = "";
    let inQuotes = false;
    let i = 0;
    const pushRow = () => {
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow.some((f) => f.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    };

    while (i < text.length) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (inQuotes) {
        if (char === '"' && nextChar === '"') {
          currentField += '"';
          i += 2;
        } else if (char === '"') {
          inQuotes = false;
          i++;
        } else {
          currentField += char;
          i++;
        }
      } else {
        if (char === '"' && currentField === "") {
          inQuotes = true;
          i++;
        } else if (char === "\t") {
          currentRow.push(currentField);
          currentField = "";
          i++;
        } else if (char === "\n") {
          pushRow();
          i++;
        } else if (char === "\r" && nextChar === "\n") {
          pushRow();
          i += 2;
        } else {
          currentField += char;
          i++;
        }
      }
    }

    pushRow();
    return rows;
  }

  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  let maxTabCount = 0;
  for (const line of lines) {
    const n = countTabs(line);
    if (n > maxTabCount) maxTabCount = n;
  }
  const columnCount = maxTabCount > 0 ? maxTabCount + 1 : fallbackColumnCount;
  if (columnCount <= 0) return [];

  const expectedTabCount = columnCount - 1;
  const rows: string[][] = [];
  let buf = "";
  let bufTabCount = 0;

  for (const line of lines) {
    const tc = countTabs(line);

    if (tc === expectedTabCount) {
      if (buf && bufTabCount === expectedTabCount) rows.push(buf.split("\t"));
      buf = "";
      bufTabCount = 0;
      rows.push(line.split("\t"));
    } else {
      buf = buf ? `${buf}\n${line}` : line;
      bufTabCount += tc;
      if (bufTabCount === expectedTabCount) {
        rows.push(buf.split("\t"));
        buf = "";
        bufTabCount = 0;
      }
    }
  }

  if (buf && bufTabCount === expectedTabCount) rows.push(buf.split("\t"));

  return rows.length > 0
    ? rows
    : lines.filter((l) => l.length > 0).map((l) => l.split("\t"));
}

export function getCellKey(rowId: string, columnId: string) {
  return `${rowId}${CELL_KEY_SEPARATOR}${columnId}`;
}

export function parseCellKey(cellKey: string): CellPosition {
  const separatorIndex = cellKey.indexOf(CELL_KEY_SEPARATOR);
  if (separatorIndex === -1) return { rowId: "", columnId: "" };
  return {
    rowId: cellKey.slice(0, separatorIndex),
    columnId: cellKey.slice(separatorIndex + CELL_KEY_SEPARATOR.length),
  };
}

export function getRowCellSelectionKey(
  bounds: CellSelectionBounds[],
  rowIndex: number,
) {
  let key = "";
  for (const bound of bounds) {
    if (rowIndex < bound.minRowIndex || rowIndex > bound.maxRowIndex) continue;
    key += `${bound.minColumnIndex}:${bound.maxColumnIndex},`;
  }
  return key;
}

export function getFocusedCellPosition(
  ranges: CellSelectionState,
): CellPosition | null {
  const range = getActiveCellRange(ranges);
  return range
    ? { rowId: range.anchorRowId, columnId: range.anchorColumnId }
    : null;
}

export function getSelectionEdgePosition(
  ranges: CellSelectionState,
): CellPosition | null {
  const range = getActiveCellRange(ranges);
  return range
    ? { rowId: range.focusRowId, columnId: range.focusColumnId }
    : null;
}

export function getHasCellRangeSelection(ranges: CellSelectionState) {
  const range = getActiveCellRange(ranges);
  if (!range) return false;

  return (
    ranges.length > 1 ||
    range.anchorRowId !== range.focusRowId ||
    range.anchorColumnId !== range.focusColumnId
  );
}

export function renderDefaultCell(context: { renderValue: () => unknown }) {
  return getTextCellValue(context.renderValue());
}

export function getHasCustomCellContent<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
) {
  const { cell, meta } = column.columnDef;

  return (
    (!meta?.variant || !!meta.editor) &&
    cell !== undefined &&
    cell !== renderDefaultCell
  );
}

export function getHasCustomCell<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
) {
  return !column.columnDef.meta?.editor && getHasCustomCellContent(column);
}

export function getIsDataColumn<TData extends RowData>(
  column: Column<DataGridFeatures, TData> | undefined,
) {
  return column?.columnDef.enableCellSelection !== false;
}

export function getColumnValueReader<TData extends RowData>(
  column:
    | { accessorFn?: (original: TData, index: number) => unknown }
    | undefined,
): ColumnValueReader<TData> {
  const accessorFn = column?.accessorFn;

  return (row) => accessorFn?.(row.original, row.index);
}

export function getColumnLabel<TData extends RowData, TValue = unknown>(
  column: Column<DataGridFeatures, TData, TValue>,
): string {
  const { header, meta } = column.columnDef;
  if (meta?.label) return meta.label;

  return typeof header === "string" ? header : column.id;
}

export function getColumnVariantOptions<
  TData extends RowData,
  TVariant extends keyof ColumnVariantOptions,
>(
  column: Column<DataGridFeatures, TData>,
  variant: TVariant,
): ColumnVariantOptions[TVariant] | null {
  const meta = column.columnDef.meta;
  return meta?.variant === variant
    ? (meta as ColumnVariantOptions[TVariant])
    : null;
}

export function getColumnVariantLabel(meta?: DataGridColumnMeta): {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  label: string;
} | null {
  switch (meta?.variant) {
    case "text":
      return { label: "Short text", icon: BaselineIcon };
    case "long-text":
      return { label: "Long text", icon: TextInitialIcon };
    case "number":
      return { label: "Number", icon: HashIcon };
    case "url":
      return { label: "URL", icon: LinkIcon };
    case "boolean":
      return meta.control === "switch"
        ? { label: "Switch", icon: ToggleRightIcon }
        : { label: "Checkbox", icon: CheckSquareIcon };
    case "select":
      return { label: "Select", icon: ListIcon };
    case "multi-select":
      return { label: "Multi-select", icon: ListChecksIcon };
    case "date":
      return { label: "Date", icon: CalendarIcon };
    case "file":
      return { label: "File", icon: FileIcon };
    default:
      return null;
  }
}

export function swapItems<T>(items: T[], first: T, second: T) {
  return items.map((item) => {
    if (item === first) return second;
    if (item === second) return first;
    return item;
  });
}

export function getColumnBorderVisibility<TData extends RowData>({
  column,
  nextColumn,
}: {
  column: Column<DataGridFeatures, TData>;
  nextColumn?: Column<DataGridFeatures, TData>;
}) {
  const isPinned = column.getIsPinned();
  const isFirstRightPinnedColumn =
    isPinned === "end" && column.getIsFirstColumn("end");
  const isLastRightPinnedColumn =
    isPinned === "end" && column.getIsLastColumn("end");

  const nextIsPinned = nextColumn?.getIsPinned();
  const isBeforeRightPinned =
    nextIsPinned === "end" && nextColumn?.getIsFirstColumn("end");

  const showEndBorder = !isBeforeRightPinned && !isLastRightPinnedColumn;
  const showStartBorder = isFirstRightPinnedColumn;

  return {
    showEndBorder,
    showStartBorder,
  };
}

type WindowedColumnEntry<T> =
  | { type: "column"; item: T; colIndex: number }
  | { type: "spacer"; key: string; size: number };

export function getWindowedColumns<T>(
  items: T[],
  columnWindow: ColumnWindow | null,
): WindowedColumnEntry<T>[] {
  if (!columnWindow) {
    return items.map((item, colIndex) => ({ type: "column", item, colIndex }));
  }

  const { startCount, centerCount, centerStart, centerEnd } = columnWindow;
  const entries: WindowedColumnEntry<T>[] = [];

  for (let colIndex = 0; colIndex < startCount; colIndex++) {
    const item = items[colIndex];
    if (item !== undefined) entries.push({ type: "column", item, colIndex });
  }

  let offset = centerStart;
  let spacerCount = 0;
  for (const windowItem of columnWindow.items) {
    const colIndex = startCount + windowItem.index;
    const item = items[colIndex];
    if (item === undefined) continue;
    if (windowItem.start > offset) {
      entries.push({
        type: "spacer",
        key: spacerCount++ === 0 ? "spacer-start" : `spacer-${spacerCount}`,
        size: windowItem.start - offset,
      });
    }
    entries.push({ type: "column", item, colIndex });
    offset = windowItem.end;
  }
  if (centerEnd > offset) {
    entries.push({
      type: "spacer",
      key: "spacer-end",
      size: centerEnd - offset,
    });
  }

  for (
    let colIndex = startCount + centerCount;
    colIndex < items.length;
    colIndex++
  ) {
    const item = items[colIndex];
    if (item !== undefined) entries.push({ type: "column", item, colIndex });
  }

  return entries;
}

export function getColumnPinningStyle<TData extends RowData>(
  column: Column<DataGridFeatures, TData>,
): React.CSSProperties {
  const isPinned = column.getIsPinned();

  return {
    insetInlineStart:
      isPinned === "start" ? `${column.getStart("start")}px` : undefined,
    insetInlineEnd:
      isPinned === "end" ? `${column.getAfter("end")}px` : undefined,
    position: isPinned ? "sticky" : "relative",
    background: "var(--background)",
    width: column.getSize(),
    zIndex: isPinned ? 20 : undefined,
  };
}

export const CELL_TINTS = {
  tinted: "bg-(--cell-tint,var(--background))",
  selected:
    "[--cell-tint:color-mix(in_srgb,var(--color-primary)_10%,var(--background))]",
  activeSearchMatch: "[--cell-tint:var(--color-orange-200)]",
  searchMatch: "[--cell-tint:var(--color-yellow-100)]",
  darkActiveSearchMatch:
    "dark:[--cell-tint:color-mix(in_srgb,var(--color-orange-900)_50%,var(--background))]",
  darkSearchMatch:
    "dark:[--cell-tint:color-mix(in_srgb,var(--color-yellow-900)_30%,var(--background))]",
} as const;

export function getCellLayoutStyle({
  width,
  pinned,
  pinnedOffset,
}: {
  width: number;
  pinned: ColumnPinningPosition;
  pinnedOffset: number;
}): React.CSSProperties {
  return {
    insetInlineStart: pinned === "start" ? `${pinnedOffset}px` : undefined,
    insetInlineEnd: pinned === "end" ? `${pinnedOffset}px` : undefined,
    position: pinned ? "sticky" : "relative",
    width,
    zIndex: pinned ? 20 : undefined,
  };
}

export function getHeaderSizeVar(headerId: string) {
  return getSizeVar("header", headerId);
}

export function getColumnFitSize({
  gridElement,
  columnId,
  minSize,
  maxSize,
  wrapperContentSize = 0,
}: {
  gridElement: HTMLElement;
  columnId: string;
  minSize: number;
  maxSize: number;
  wrapperContentSize?: number;
}): number | null {
  const cellElements = gridElement.querySelectorAll<HTMLElement>(
    `:is([data-slot="data-grid-header-cell"], [data-slot="data-grid-cell"])[data-column-id="${CSS.escape(columnId)}"]`,
  );
  if (cellElements.length === 0) return null;

  let cellChromeSize = 0;
  for (const cellElement of cellElements) {
    if (cellElement.dataset.slot !== "data-grid-cell") continue;
    cellChromeSize =
      cellElement.getBoundingClientRect().width - cellElement.clientWidth;
    break;
  }

  const measurer = document.createElement("div");
  measurer.setAttribute("aria-hidden", "true");
  Object.assign(measurer.style, {
    position: "absolute",
    top: "0",
    insetInlineStart: "0",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    visibility: "hidden",
    pointerEvents: "none",
    contain: "layout style",
  });

  for (const cellElement of cellElements) {
    const clone = cellElement.cloneNode(true) as HTMLElement;
    clone.removeAttribute("id");
    Object.assign(clone.style, {
      position: "static",
      width: "max-content",
      minWidth: "0",
      maxWidth: "none",
    });
    for (const element of clone.querySelectorAll<HTMLElement>("*")) {
      element.style.whiteSpace = "nowrap";
      element.style.flexWrap = "nowrap";
      element.style.webkitLineClamp = "unset";
    }
    measurer.append(clone);
  }

  gridElement.append(measurer);
  let contentSize =
    wrapperContentSize > 0 ? wrapperContentSize + cellChromeSize : 0;
  for (const clone of measurer.children) {
    contentSize = Math.max(contentSize, clone.getBoundingClientRect().width);
  }
  measurer.remove();

  return Math.min(maxSize, Math.max(minSize, Math.ceil(contentSize)));
}

export function getRowDisplayIndex<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
  rowId: string,
) {
  return table.getRowModel().rowsById[rowId]?.getDisplayIndex() ?? -1;
}

export function getTabTargetCell({
  rowIndex,
  columnId,
  columnIds,
  rowCount,
  isBackward,
  getIsColumnTabbable = () => true,
}: {
  rowIndex: number;
  columnId: string;
  columnIds: string[];
  rowCount: number;
  isBackward: boolean;
  getIsColumnTabbable?: (columnId: string) => boolean;
}): { rowIndex: number; columnId: string } | null {
  const colIndex = columnIds.indexOf(columnId);
  if (colIndex === -1 || !columnIds.some(getIsColumnTabbable)) return null;

  const step = isBackward ? -1 : 1;
  let nextRowIndex = rowIndex;
  let nextColIndex = colIndex;

  while (true) {
    nextColIndex += step;
    if (nextColIndex >= columnIds.length) {
      nextColIndex = 0;
      nextRowIndex++;
    } else if (nextColIndex < 0) {
      nextColIndex = columnIds.length - 1;
      nextRowIndex--;
    }

    if (nextRowIndex < 0 || nextRowIndex >= rowCount) return null;

    const nextColumnId = columnIds[nextColIndex];
    if (nextColumnId && getIsColumnTabbable(nextColumnId)) {
      return { rowIndex: nextRowIndex, columnId: nextColumnId };
    }
  }
}

function matchSelectOption(
  value: string,
  options: { value: string; label: string }[],
): string | undefined {
  return options.find(
    (o) =>
      o.value === value ||
      o.value.toLowerCase() === value.toLowerCase() ||
      o.label.toLowerCase() === value.toLowerCase(),
  )?.value;
}

function parseMultiSelectValues(text: string): string[] {
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    // Falls back to comma-separated values.
  }
  return text ? text.split(",").map((item) => item.trim()) : [];
}

function parseTextValue(text: string): unknown {
  if (ISO_DATE_REGEX.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString();
  }

  const firstChar = text[0];
  if (
    firstChar !== "[" &&
    firstChar !== "{" &&
    firstChar !== "t" &&
    firstChar !== "f"
  ) {
    return text;
  }

  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) {
      if (parsed.length > 0 && parsed.every(getIsFileCellData)) {
        return parsed.map((file) => file.name).join(", ");
      }
      if (parsed.every((item) => typeof item === "string")) {
        return parsed.join(", ");
      }
    } else if (typeof parsed === "boolean") {
      return parsed ? "Checked" : "Unchecked";
    }
  } catch {
    const lower = text.toLowerCase();
    if (lower === "true" || lower === "false") {
      return lower === "true" ? "Checked" : "Unchecked";
    }
  }
  return text;
}

function countTabs(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s[i] === "\t") n++;
  return n;
}

function getActiveCellRange(ranges: CellSelectionState) {
  return ranges[ranges.length - 1] ?? null;
}

let rootFontScale: number | null = null;

export function getRootFontScale(): number {
  if (rootFontScale !== null) return rootFontScale;
  if (typeof document === "undefined") return 1;
  const fontSize = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  rootFontScale = fontSize > 0 ? fontSize / 16 : 1;
  window.addEventListener(
    "resize",
    () => {
      rootFontScale = null;
    },
    { once: true },
  );
  return rootFontScale;
}

export function getRowHeightValue(rowHeight: RowHeightValue): number {
  return Math.round(ROW_HEIGHTS[rowHeight] * getRootFontScale());
}

export function getLineCount(rowHeight: RowHeightValue): number {
  return LINE_COUNTS[rowHeight];
}

export function scrollCellIntoView<TData extends RowData>(params: {
  container: HTMLDivElement;
  targetCell: HTMLDivElement;
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  viewportOffset: number;
  direction?: "left" | "right" | "home" | "end";
  isRtl: boolean;
}): void {
  const { container, targetCell, tableRef, direction, viewportOffset, isRtl } =
    params;

  const containerRect = container.getBoundingClientRect();
  const cellRect = targetCell.getBoundingClientRect();

  const hasNegativeScroll = container.scrollLeft < 0;
  const isActuallyRtl = isRtl || hasNegativeScroll;

  const currentTable = tableRef.current;
  const columnId = targetCell.dataset.columnId;
  if (columnId && currentTable?.getColumn(columnId)?.getIsPinned()) return;

  const leftPinnedColumns = currentTable?.getStartVisibleLeafColumns() ?? [];
  const rightPinnedColumns = currentTable?.getEndVisibleLeafColumns() ?? [];

  const leftPinnedWidth = leftPinnedColumns.reduce(
    (sum, c) => sum + c.getSize(),
    0,
  );
  const rightPinnedWidth = rightPinnedColumns.reduce(
    (sum, c) => sum + c.getSize(),
    0,
  );

  const viewportLeft = isActuallyRtl
    ? containerRect.left + rightPinnedWidth + viewportOffset
    : containerRect.left + leftPinnedWidth + viewportOffset;
  const viewportRight = isActuallyRtl
    ? containerRect.right - leftPinnedWidth - viewportOffset
    : containerRect.right - rightPinnedWidth - viewportOffset;

  const isFullyVisible =
    cellRect.left >= viewportLeft && cellRect.right <= viewportRight;

  if (isFullyVisible) return;

  const isClippedLeft = cellRect.left < viewportLeft;
  const isClippedRight = cellRect.right > viewportRight;

  let scrollDelta = 0;

  if (!direction) {
    if (isClippedRight) {
      scrollDelta = cellRect.right - viewportRight;
    } else if (isClippedLeft) {
      scrollDelta = cellRect.left - viewportLeft;
    }
  } else {
    const shouldScrollRight = isActuallyRtl
      ? direction === "right" || direction === "home"
      : direction === "right" || direction === "end";

    if (shouldScrollRight) {
      scrollDelta = cellRect.right - viewportRight;
    } else {
      scrollDelta = cellRect.left - viewportLeft;
    }
  }

  container.scrollLeft += scrollDelta;
}

export function getCellElement(
  container: HTMLElement,
  rowId: string,
  columnId: string,
) {
  return container.querySelector<HTMLDivElement>(
    `[data-slot="data-grid-cell"]:not([data-preview])[data-row-id="${escapeAttributeValue(rowId)}"][data-column-id="${escapeAttributeValue(columnId)}"]`,
  );
}

export function getCellFocusTarget(cellElement: HTMLElement): HTMLElement {
  if (cellElement.dataset.utility === undefined) return cellElement;
  return (
    cellElement.querySelector<HTMLElement>(
      'button, a[href], [role="checkbox"]',
    ) ?? cellElement
  );
}

export function getIsInPopover(element: unknown): boolean {
  if (!(element instanceof Element)) return false;

  return (
    element.closest("[data-grid-cell-editor]") !== null ||
    element.closest("[data-grid-popover]") !== null ||
    element.closest("[data-slot='dropdown-menu-content']") !== null ||
    element.closest("[data-slot='popover-content']") !== null ||
    element.closest("[data-slot='select-content']") !== null ||
    element.closest("[data-slot='faceted-content']") !== null
  );
}

export function getIsEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;

  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

export function getIsPointOnScrollbar(
  container: HTMLElement | null,
  clientX: number,
  clientY: number,
): boolean {
  if (!container) return false;

  const rect = container.getBoundingClientRect();
  const isRtl = getComputedStyle(container).direction === "rtl";

  if (container.scrollHeight > container.clientHeight) {
    const edgeDistance = isRtl ? clientX - rect.left : rect.right - clientX;
    if (edgeDistance >= 0 && edgeDistance <= SCROLLBAR_HITBOX_SIZE) return true;
  }

  if (container.scrollWidth > container.clientWidth) {
    const edgeDistance = rect.bottom - clientY;
    if (edgeDistance >= 0 && edgeDistance <= SCROLLBAR_HITBOX_SIZE) return true;
  }

  return false;
}

export function getIsEventOnScrollbar(
  event: React.MouseEvent<HTMLElement>,
): boolean {
  return getIsPointOnScrollbar(
    event.currentTarget.closest<HTMLElement>('[data-slot="data-grid"]'),
    event.clientX,
    event.clientY,
  );
}

export function insertTextAtSelection(
  element: HTMLTextAreaElement | HTMLInputElement,
  text: string,
) {
  const start = element.selectionStart ?? element.value.length;
  const end = element.selectionEnd ?? start;
  element.focus();
  element.setSelectionRange(start, end);

  const valueBeforeInsert = element.value;

  const inserted = execInsertText(text);
  if (inserted && element.value !== valueBeforeInsert) return;

  element.setRangeText(text, start, end, "end");
  dispatchInsertTextInput(element, text);
}

export function replaceEditableText(element: HTMLElement, text: string) {
  element.focus();
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(element);
  selection?.removeAllRanges();
  selection?.addRange(range);

  const textBeforeInsert = element.textContent;
  const inserted = execInsertText(text);
  if (inserted && element.textContent !== textBeforeInsert) return;

  element.textContent = text;
  moveCaretToEnd(element);
  dispatchInsertTextInput(element, text);
}

export function moveCaretToEnd(element: HTMLElement) {
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
  element.scrollLeft =
    getComputedStyle(element).direction === "rtl"
      ? -element.scrollWidth
      : element.scrollWidth;
}

export function getUrlHref(urlString: string): string {
  const trimmed = urlString.trim();
  if (!trimmed || UNSAFE_PROTOCOL_REGEX.test(trimmed)) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  return `http://${trimmed}`;
}

export function parseLocalDate(dateStr: unknown): Date | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return dateStr;
  if (typeof dateStr !== "string") return null;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/.exec(dateStr);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatDateToString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDateForDisplay(dateStr: unknown): string {
  const date = parseLocalDate(dateStr);
  if (!date) return typeof dateStr === "string" ? dateStr : "";
  return date.toLocaleDateString();
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0 || !Number.isFinite(bytes)) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.min(
    sizes.length - 1,
    Math.floor(Math.log(bytes) / Math.log(k)),
  );
  return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

export function getFileIcon(
  type: string,
): React.ComponentType<React.SVGProps<SVGSVGElement>> {
  if (type.startsWith("image/")) return FileImage;
  if (type.startsWith("video/")) return FileVideo;
  if (type.startsWith("audio/")) return FileAudio;
  if (type.includes("pdf")) return FileText;
  if (type.includes("zip") || type.includes("rar")) return FileArchive;
  if (
    type.includes("word") ||
    type.includes("document") ||
    type.includes("doc")
  ) {
    return FileText;
  }
  if (
    type.includes("sheet") ||
    type.includes("excel") ||
    type.includes("xls")
  ) {
    return FileSpreadsheet;
  }
  if (
    type.includes("presentation") ||
    type.includes("powerpoint") ||
    type.includes("ppt")
  ) {
    return Presentation;
  }
  return File;
}

export function execInsertText(text: string) {
  return (
    typeof document.execCommand === "function" &&
    document.execCommand("insertText", false, text)
  );
}

function escapeAttributeValue(value: string) {
  return value.replace(/["\\]/g, "\\$&");
}

function dispatchInsertTextInput(element: HTMLElement, text: string) {
  element.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      data: text,
      inputType: "insertText",
    }),
  );
}

const objectUrlsByStore = new WeakMap<object, Set<string>>();

export function createFileObjectUrl<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
  file: File,
) {
  const url = URL.createObjectURL(file);
  let urls = objectUrlsByStore.get(table.store);
  if (!urls) {
    urls = new Set();
    objectUrlsByStore.set(table.store, urls);
  }
  urls.add(url);
  return url;
}

export function revokeFileObjectUrls<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
  data: readonly RowData[] = [],
) {
  const urls = objectUrlsByStore.get(table.store);
  if (!urls) return;
  objectUrlsByStore.delete(table.store);

  const keptUrls = new Set<string>();
  for (const row of data) {
    if (typeof row !== "object" || row === null) continue;
    for (const value of Object.values(row)) {
      if (!Array.isArray(value)) continue;
      for (const file of value) {
        const url = (file as { url?: unknown } | null)?.url;
        if (typeof url === "string" && urls.has(url)) keptUrls.add(url);
      }
    }
  }
  for (const url of urls) {
    if (!keptUrls.has(url)) URL.revokeObjectURL(url);
  }
}

function getSizeVar(prefix: string, id: string) {
  return `calc(var(--${prefix}-${id.replace(/[^\w-]/g, "\\$&")}-size) * 1px)`;
}
