import { tryCatchSync } from '@activepieces/core-utils';
import { TABLE_V2_SORT_LIMITS } from '@activepieces/shared';
import {
  ColumnPinningState,
  ColumnSizingState,
  SortingState,
} from '@tanstack/react-table';

import { ApStorage } from '@/lib/ap-browser-storage';
import { authenticationSession } from '@/lib/authentication-session';

function readSorting({
  searchParams,
  fieldIds,
}: {
  searchParams: URLSearchParams;
  fieldIds: string[];
}): SortingState {
  const sorting = searchParams
    .getAll(SORT_PARAM)
    .map((value) => value.split(SORT_SEPARATOR))
    .filter(
      ([fieldId, direction]) =>
        fieldIds.includes(fieldId) &&
        (direction === SortDirection.ASC || direction === SortDirection.DESC),
    )
    .map(([fieldId, direction]) => ({
      id: fieldId,
      desc: direction === SortDirection.DESC,
    }));
  const uniqueSortByFieldId = new Map(
    sorting.map((columnSort) => [columnSort.id, columnSort]),
  );
  return [...uniqueSortByFieldId.values()].slice(
    0,
    TABLE_V2_SORT_LIMITS.maxKeys,
  );
}

function withSorting({
  searchParams,
  sorting,
}: {
  searchParams: URLSearchParams;
  sorting: SortingState;
}): URLSearchParams {
  const next = new URLSearchParams(searchParams);
  next.delete(SORT_PARAM);
  for (const columnSort of sorting) {
    next.append(
      SORT_PARAM,
      [
        columnSort.id,
        columnSort.desc ? SortDirection.DESC : SortDirection.ASC,
      ].join(SORT_SEPARATOR),
    );
  }
  return next;
}

function readColumnWidths({
  tableExternalId,
}: {
  tableExternalId: string;
}): ColumnSizingState {
  const { data } = tryCatchSync(() =>
    JSON.parse(
      ApStorage.getInstance().getItem(
        storageKey({ kind: StorageKind.COLUMN_WIDTHS, tableExternalId }),
      ) ?? '{}',
    ),
  );
  if (typeof data !== 'object' || data === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(data).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isFinite(entry[1]),
    ),
  );
}

function saveColumnWidths({
  tableExternalId,
  columnWidths,
}: {
  tableExternalId: string;
  columnWidths: ColumnSizingState;
}): void {
  tryCatchSync(() =>
    ApStorage.getInstance().setItem(
      storageKey({ kind: StorageKind.COLUMN_WIDTHS, tableExternalId }),
      JSON.stringify(columnWidths),
    ),
  );
}

function readHiddenFieldIds({
  tableExternalId,
}: {
  tableExternalId: string;
}): string[] {
  return readFieldIds({ kind: StorageKind.HIDDEN_FIELDS, tableExternalId });
}

function saveHiddenFieldIds({
  tableExternalId,
  hiddenFieldIds,
}: {
  tableExternalId: string;
  hiddenFieldIds: string[];
}): void {
  saveFieldIds({
    kind: StorageKind.HIDDEN_FIELDS,
    tableExternalId,
    fieldIds: hiddenFieldIds,
  });
}

function readUnwrappedFieldIds({
  tableExternalId,
}: {
  tableExternalId: string;
}): string[] {
  return readFieldIds({ kind: StorageKind.UNWRAPPED_FIELDS, tableExternalId });
}

function saveUnwrappedFieldIds({
  tableExternalId,
  unwrappedFieldIds,
}: {
  tableExternalId: string;
  unwrappedFieldIds: string[];
}): void {
  saveFieldIds({
    kind: StorageKind.UNWRAPPED_FIELDS,
    tableExternalId,
    fieldIds: unwrappedFieldIds,
  });
}

function readFieldIds({
  kind,
  tableExternalId,
}: {
  kind: StorageKind;
  tableExternalId: string;
}): string[] {
  const { data } = tryCatchSync(() =>
    JSON.parse(
      ApStorage.getInstance().getItem(storageKey({ kind, tableExternalId })) ??
        '[]',
    ),
  );
  return toFieldIds(data);
}

function saveFieldIds({
  kind,
  tableExternalId,
  fieldIds,
}: {
  kind: StorageKind;
  tableExternalId: string;
  fieldIds: string[];
}): void {
  tryCatchSync(() =>
    ApStorage.getInstance().setItem(
      storageKey({ kind, tableExternalId }),
      JSON.stringify(fieldIds),
    ),
  );
}

function readPinnedFieldIds({
  tableExternalId,
}: {
  tableExternalId: string;
}): ColumnPinningState {
  const { data } = tryCatchSync(() =>
    JSON.parse(
      ApStorage.getInstance().getItem(
        storageKey({ kind: StorageKind.PINNED_FIELDS, tableExternalId }),
      ) ?? '{}',
    ),
  );
  return {
    start: toFieldIds(data?.start),
    end: toFieldIds(data?.end),
  };
}

function savePinnedFieldIds({
  tableExternalId,
  pinnedFieldIds,
}: {
  tableExternalId: string;
  pinnedFieldIds: ColumnPinningState;
}): void {
  tryCatchSync(() =>
    ApStorage.getInstance().setItem(
      storageKey({ kind: StorageKind.PINNED_FIELDS, tableExternalId }),
      JSON.stringify(pinnedFieldIds),
    ),
  );
}

function toFieldIds(data: unknown): string[] {
  return Array.isArray(data)
    ? data.filter((item): item is string => typeof item === 'string')
    : [];
}

function storageKey({
  kind,
  tableExternalId,
}: {
  kind: StorageKind;
  tableExternalId: string;
}): string {
  return [
    'tables-v2',
    kind,
    authenticationSession.getProjectId(),
    tableExternalId,
  ].join(':');
}

enum StorageKind {
  COLUMN_WIDTHS = 'column-widths',
  HIDDEN_FIELDS = 'hidden-fields',
  PINNED_FIELDS = 'pinned-fields',
  UNWRAPPED_FIELDS = 'unwrapped-fields',
}

enum SortDirection {
  ASC = 'asc',
  DESC = 'desc',
}

const SORT_PARAM = 'sort';
const SORT_SEPARATOR = '~';

export const tableV2ViewState = {
  readSorting,
  withSorting,
  readColumnWidths,
  saveColumnWidths,
  readHiddenFieldIds,
  saveHiddenFieldIds,
  readPinnedFieldIds,
  savePinnedFieldIds,
  readUnwrappedFieldIds,
  saveUnwrappedFieldIds,
};
