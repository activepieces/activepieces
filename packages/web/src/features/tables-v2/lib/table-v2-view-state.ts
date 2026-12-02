import { tryCatchSync } from '@activepieces/core-utils';
import { TABLE_V2_SORT_LIMITS } from '@activepieces/shared';
import { ColumnSizingState, SortingState } from '@tanstack/react-table';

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
      ApStorage.getInstance().getItem(columnWidthsKey({ tableExternalId })) ??
        '{}',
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
      columnWidthsKey({ tableExternalId }),
      JSON.stringify(columnWidths),
    ),
  );
}

function columnWidthsKey({
  tableExternalId,
}: {
  tableExternalId: string;
}): string {
  return [
    'tables-v2',
    'column-widths',
    authenticationSession.getProjectId(),
    tableExternalId,
  ].join(':');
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
};
