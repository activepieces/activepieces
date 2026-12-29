import { SeekPage } from '@activepieces/core-utils';
import {
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  tableV2RecordOrder,
  TableV2SortKey,
} from '@activepieces/shared';
import { InfiniteData } from '@tanstack/react-query';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';

function appendRecordsToLastRecordPage({
  recordPages,
  records,
}: {
  recordPages: RecordPages;
  records: TableV2Record[];
}): RecordPages {
  const lastIndex = recordPages.pages.length - 1;
  return {
    ...recordPages,
    pages: recordPages.pages.map((page, index) =>
      index === lastIndex
        ? { ...page, data: [...page.data, ...records] }
        : page,
    ),
  };
}

function filterOutRecords({
  recordPages,
  recordIds,
}: {
  recordPages: RecordPages;
  recordIds: Set<string>;
}): RecordPages {
  return {
    ...recordPages,
    pages: recordPages.pages.map((page) => ({
      ...page,
      data: page.data.filter((record) => !recordIds.has(record.id)),
    })),
  };
}

function findChangedRecordIds({
  changes,
  fieldExternalIds,
}: {
  changes: CellChange[];
  fieldExternalIds: Set<string>;
}): Set<string> {
  return new Set(
    changes
      .filter((change) => fieldExternalIds.has(change.columnId))
      .map((change) => change.rowId),
  );
}

function moveEditedRecordsToSortedPlace({
  recordPages,
  recordPagesBeforeEdit,
  editedRecordIds,
  sort,
  fields,
}: {
  recordPages: RecordPages;
  recordPagesBeforeEdit: RecordPages;
  editedRecordIds: Set<string>;
  sort: TableV2SortKey[];
  fields: TableV2FieldResponse[];
}): RecordPages {
  const { pages } = recordPages;
  const records = tableV2RecordOrder.moveEditedRecordsToSortedPlace({
    loadedRecordsFromServer: pages.flatMap((page) => page.data),
    editedRecordIds,
    sort,
    fields,
    nextPageStartsAfter: findLastRecordBeforeNextPage(recordPagesBeforeEdit),
  });
  const pageEnds = pages.map((_page, index) =>
    pages
      .slice(0, index + 1)
      .reduce((total, page) => total + page.data.length, 0),
  );
  return {
    ...recordPages,
    pages: pages.map((page, index) => ({
      ...page,
      data: records.slice(
        index === 0 ? 0 : pageEnds[index - 1],
        index === pages.length - 1 ? undefined : pageEnds[index],
      ),
    })),
  };
}

function findLastRecordBeforeNextPage(
  recordPages: RecordPages,
): TableV2Record | null {
  if (isNil(recordPages.pages.at(-1)?.next)) {
    return null;
  }
  return recordPages.pages.flatMap((page) => page.data).at(-1) ?? null;
}

function toUpdatedRecords(changes: CellChange[]): UpdatedRecord[] {
  return [...Map.groupBy(changes, (change) => change.rowId)].map(
    ([id, recordChanges]) => ({
      id,
      fields: Object.fromEntries(
        recordChanges.map((change) => [change.columnId, change.newValue]),
      ),
    }),
  );
}

function applyCellChanges({
  recordPages,
  changes,
  pickValue,
}: {
  recordPages: RecordPages;
  changes: CellChange[];
  pickValue: (change: CellChange) => unknown;
}): RecordPages {
  const changesByRecordId = Map.groupBy(changes, (change) => change.rowId);
  return {
    ...recordPages,
    pages: recordPages.pages.map((page) => ({
      ...page,
      data: page.data.map((record) => {
        const recordChanges = changesByRecordId.get(record.id);
        if (!recordChanges) {
          return record;
        }
        return {
          ...record,
          fields: {
            ...record.fields,
            ...Object.fromEntries(
              recordChanges.map((change) => [
                change.columnId,
                pickValue(change),
              ]),
            ),
          },
        };
      }),
    })),
  };
}

export const tableV2RecordPages = {
  appendRecordsToLastRecordPage,
  filterOutRecords,
  findChangedRecordIds,
  moveEditedRecordsToSortedPlace,
  toUpdatedRecords,
  applyCellChanges,
};

export type RecordPages = InfiniteData<SeekPage<TableV2Record>>;

type UpdatedRecord = {
  id: string;
  fields: Record<string, unknown>;
};
