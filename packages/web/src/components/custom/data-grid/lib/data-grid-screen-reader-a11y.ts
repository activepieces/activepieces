import type { SortingState } from '@tanstack/react-table';
import { t } from 'i18next';

import type { PasteResult } from '@/components/custom/data-grid/lib/data-grid-types';

const ANNOUNCE_DELAY_MS = 150;
const CLEAR_DELAY_MS = 5000;

let announcer: Announcer | null = null;

function announce(message: string) {
  if (!message) return;
  const current = getAnnouncer();
  if (!current) return;

  const { region } = current;
  region.pending = message;
  if (region.timer !== null) clearTimeout(region.timer);
  region.timer = setTimeout(() => flush(region), ANNOUNCE_DELAY_MS);
}

const defaultDataGridMessages: DataGridMessages = {
  sorted: getSortedMessage,
  rowSelected: (rowNumber) => t('Row {rowNumber} selected', { rowNumber }),
  rowDeselected: (rowNumber) => t('Row {rowNumber} deselected', { rowNumber }),
  rowsSelected: (count) =>
    count === 0 ? t('No rows selected') : t('dataGridRowsSelected', { count }),
  allRowsSelected: () => t('All rows selected'),
  cellsEdited: (count, columnLabel) =>
    count === 1 && columnLabel
      ? t('{columnLabel} updated', { columnLabel })
      : t('dataGridCellsUpdated', { count }),
  rowsAdded: (count) => t('dataGridRowsAdded', { count }),
  rowsDeleted: (count) => t('dataGridRowsDeleted', { count }),
  undone: (change) => t('Undo: {change}', { change }),
  redone: (change) => t('Redo: {change}', { change }),
  cellsPasted: ({ cellCount, addedRowCount, skippedCount }) =>
    [
      t('dataGridCellsPasted', { count: cellCount }),
      skippedCount > 0
        ? t('dataGridCellsSkipped', { count: skippedCount })
        : '',
      addedRowCount > 0 ? t('dataGridRowsAdded', { count: addedRowCount }) : '',
    ]
      .filter(Boolean)
      .join(', '),
};

function getUndoRedoMessage(
  messages: DataGridMessages,
  reason: 'undo' | 'redo',
  { cellCount, columnLabel, addedRowCount, removedRowCount }: UndoRedoChange,
) {
  const change = [
    cellCount > 0 ? messages.cellsEdited(cellCount, columnLabel) : '',
    addedRowCount > 0 ? messages.rowsAdded(addedRowCount) : '',
    removedRowCount > 0 ? messages.rowsDeleted(removedRowCount) : '',
  ]
    .filter(Boolean)
    .join(', ');
  if (!change) return null;
  return reason === 'undo' ? messages.undone(change) : messages.redone(change);
}

function getRowSelectionMessage(
  messages: DataGridMessages,
  {
    selectedCount,
    isAllSelected,
    changedCount,
    changedRowNumber,
    isChangedRowSelected,
  }: RowSelectionChange,
) {
  if (changedCount === 0) return null;
  if (isAllSelected) return messages.allRowsSelected(selectedCount);
  if (changedCount === 1 && changedRowNumber !== null) {
    return isChangedRowSelected
      ? messages.rowSelected(changedRowNumber)
      : messages.rowDeselected(changedRowNumber);
  }
  return messages.rowsSelected(selectedCount);
}

function getIsSameCellValue(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (getIsEmptyCellValue(a) && getIsEmptyCellValue(b)) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  return (
    a.length === b.length && a.every((item, index) => Object.is(item, b[index]))
  );
}

function getSortingKey(sorting: SortingState) {
  return sorting.map(({ id, desc }) => `${id}:${desc ? 'd' : 'a'}`).join(',');
}

const visuallyHiddenStyle: Partial<CSSStyleDeclaration> = {
  border: '0',
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  height: '1px',
  margin: '-1px',
  overflow: 'hidden',
  padding: '0',
  position: 'absolute',
  width: '1px',
  whiteSpace: 'nowrap',
};

function getAnnouncer() {
  if (typeof document === 'undefined') return null;
  if (announcer?.root.isConnected) return announcer;

  const root = document.createElement('div');
  root.dataset.liveAnnouncer = '';
  Object.assign(root.style, visuallyHiddenStyle);
  document.body.prepend(root);

  announcer = { root, region: createRegion(root) };
  return announcer;
}

function createRegion(root: HTMLElement): LiveRegion {
  const element = document.createElement('div');
  element.setAttribute('role', 'log');
  element.setAttribute('aria-live', 'polite');
  element.setAttribute('aria-relevant', 'additions');
  element.dataset.liveAnnouncer = 'polite';
  root.appendChild(element);
  return { element, pending: null, timer: null };
}

function flush(region: LiveRegion) {
  region.timer = null;
  const message = region.pending;
  region.pending = null;
  if (!message) return;

  const node = document.createElement('div');
  node.textContent = message;
  region.element.appendChild(node);

  setTimeout(() => node.remove(), CLEAR_DELAY_MS);
}

function getSortedMessage(sorting: SortDescription[]) {
  if (sorting.length === 0) return t('Sorting cleared');
  const sorts = sorting
    .map(({ label, desc }) =>
      desc
        ? t('{label}, descending', { label })
        : t('{label}, ascending', { label }),
    )
    .join(t(', then by '));
  return t('Sorted by {sorts}', { sorts });
}

function getIsEmptyCellValue(value: unknown) {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

export const dataGridScreenReaderA11y = {
  announce,
  defaultDataGridMessages,
  getUndoRedoMessage,
  getRowSelectionMessage,
  getIsSameCellValue,
  getSortingKey,
};

interface LiveRegion {
  element: HTMLElement;
  pending: string | null;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Announcer {
  root: HTMLElement;
  region: LiveRegion;
}

interface SortDescription {
  label: string;
  desc: boolean;
}

interface RowSelectionChange {
  selectedCount: number;
  isAllSelected: boolean;
  changedCount: number;
  changedRowNumber: number | null;
  isChangedRowSelected: boolean;
}

interface UndoRedoChange {
  cellCount: number;
  columnLabel: string | null;
  addedRowCount: number;
  removedRowCount: number;
}

export interface DataGridMessages {
  sorted: (sorting: SortDescription[]) => string;
  rowSelected: (rowNumber: number) => string;
  rowDeselected: (rowNumber: number) => string;
  rowsSelected: (count: number) => string;
  allRowsSelected: (count: number) => string;
  cellsEdited: (count: number, columnLabel: string | null) => string;
  rowsAdded: (count: number) => string;
  rowsDeleted: (count: number) => string;
  undone: (change: string) => string;
  redone: (change: string) => string;
  cellsPasted: (result: PasteResult) => string;
}
