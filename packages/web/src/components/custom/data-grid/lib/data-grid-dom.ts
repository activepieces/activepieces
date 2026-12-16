import type { RowData, Table } from '@tanstack/react-table';
import type * as React from 'react';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';

const SCROLLBAR_HITBOX_SIZE = 16;

function scrollCellIntoView<TData extends RowData>({
  container,
  targetCell,
  table,
  viewportOffset,
}: {
  container: HTMLDivElement;
  targetCell: HTMLDivElement;
  table: Table<DataGridFeatures, TData>;
  viewportOffset: number;
}): void {
  const columnId = targetCell.dataset.columnId;
  if (columnId && table.getColumn(columnId)?.getIsPinned()) return;

  const containerRect = container.getBoundingClientRect();
  const cellRect = targetCell.getBoundingClientRect();
  const startPinnedWidth = getTotalColumnWidth(
    table.getStartVisibleLeafColumns(),
  );
  const endPinnedWidth = getTotalColumnWidth(table.getEndVisibleLeafColumns());

  const viewportLeft = containerRect.left + startPinnedWidth + viewportOffset;
  const viewportRight = containerRect.right - endPinnedWidth - viewportOffset;

  const isFullyVisible =
    cellRect.left >= viewportLeft && cellRect.right <= viewportRight;

  if (isFullyVisible) return;

  const isClippedLeft = cellRect.left < viewportLeft;
  const isClippedRight = cellRect.right > viewportRight;

  let scrollDelta = 0;

  if (isClippedRight) {
    scrollDelta = cellRect.right - viewportRight;
  } else if (isClippedLeft) {
    scrollDelta = cellRect.left - viewportLeft;
  }

  container.scrollLeft += scrollDelta;
}

function getTotalColumnWidth(columns: { getSize: () => number }[]): number {
  return columns.reduce((total, column) => total + column.getSize(), 0);
}

function getCellElement(
  container: HTMLElement,
  rowId: string,
  columnId: string,
) {
  return container.querySelector<HTMLDivElement>(
    `[data-slot="data-grid-cell"]:not([data-preview])[data-row-id="${escapeAttributeValue(
      rowId,
    )}"][data-column-id="${escapeAttributeValue(columnId)}"]`,
  );
}

function getCellFocusTarget(cellElement: HTMLElement): HTMLElement {
  if (cellElement.dataset.nonSelectable === undefined) return cellElement;
  return (
    cellElement.querySelector<HTMLElement>(
      'button, a[href], [role="checkbox"]',
    ) ?? cellElement
  );
}

function getIsInPopover(element: unknown): boolean {
  if (!(element instanceof Element)) return false;

  return (
    element.closest('[data-grid-cell-editor]') !== null ||
    element.closest('[data-grid-popover]') !== null ||
    element.closest("[data-slot='dropdown-menu-content']") !== null ||
    element.closest("[data-slot='popover-content']") !== null ||
    element.closest("[data-slot='select-content']") !== null
  );
}

function getIsEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;

  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

function getIsPointOnScrollbar(
  container: HTMLElement | null,
  clientX: number,
  clientY: number,
): boolean {
  if (!container) return false;

  const rect = container.getBoundingClientRect();
  const isRtl = getComputedStyle(container).direction === 'rtl';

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

function getIsEventOnScrollbar(event: React.MouseEvent<HTMLElement>): boolean {
  return getIsPointOnScrollbar(
    event.currentTarget.closest<HTMLElement>('[data-slot="data-grid"]'),
    event.clientX,
    event.clientY,
  );
}

function escapeAttributeValue(value: string) {
  return value.replace(/["\\]/g, '\\$&');
}

export const dataGridDom = {
  scrollCellIntoView,
  getCellElement,
  getCellFocusTarget,
  getIsInPopover,
  getIsEditableTarget,
  getIsEventOnScrollbar,
};
