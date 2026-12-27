// @vitest-environment jsdom
import { FieldType, TableV2FieldResponse, TableV2Record, TableV2SortOrder } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { tableV2GridRows } from '@/features/tables-v2/lib/table-v2-grid-rows';
import { tableV2RecordPages } from '@/features/tables-v2/lib/table-v2-record-pages';

describe('tableV2RecordPages', () => {
  it('applyCellChanges copies the changed record and keeps the others', () => {
    const recordPages = frozenRecordPages();
    const [first, second] = recordPages.pages[0].data;

    const result = tableV2RecordPages.applyCellChanges({
      recordPages,
      changes: [{ rowId: 'r1', columnId: 'amount', previousValue: 1, newValue: 5 }],
      pickValue: (change) => change.newValue,
    });

    const [newFirst, newSecond] = result.pages[0].data;
    expect(newFirst).not.toBe(first);
    expect(newFirst.fields).toEqual({ amount: 5 });
    expect(newSecond).toBe(second);
  });

  it('appendRecordsToLastRecordPage, filterOutRecords and moveEditedRecordsToSortedPlace keep every record object they do not change', () => {
    const recordPages = frozenRecordPages();
    const [first, second] = recordPages.pages[0].data;
    const added = deepFreeze(record({ id: 'r3', amount: 3 }));

    const withAdded = tableV2RecordPages.appendRecordsToLastRecordPage({ recordPages, records: [added] });
    const filtered = tableV2RecordPages.filterOutRecords({ recordPages, recordIds: new Set(['r1']) });
    const moved = tableV2RecordPages.moveEditedRecordsToSortedPlace({
      recordPages,
      recordPagesBeforeEdit: recordPages,
      editedRecordIds: new Set(['r1']),
      sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }],
      fields: [amountField()],
    });

    expect(withAdded.pages[0].data).toEqual([first, second, added]);
    expect(withAdded.pages[0].data[0]).toBe(first);
    expect(filtered.pages[0].data).toHaveLength(1);
    expect(filtered.pages[0].data[0]).toBe(second);
    expect(moved.pages[0].data[0]).toBe(second);
    expect(moved.pages[0].data[1]).toBe(first);
  });

  it('moveEditedRecordsToSortedPlace keeps every edited record that still sorts before the next page', () => {
    const recordPagesBeforeEdit = deepFreeze({
      ...frozenRecordPages(),
      pages: [{ ...frozenRecordPages().pages[0], next: 'next-page-cursor' }],
    });
    const recordPages = tableV2RecordPages.applyCellChanges({
      recordPages: recordPagesBeforeEdit,
      changes: [
        { rowId: 'r1', columnId: 'amount', previousValue: 1, newValue: 2 },
        { rowId: 'r2', columnId: 'amount', previousValue: 2, newValue: 1 },
      ],
      pickValue: (change) => change.newValue,
    });

    const moved = tableV2RecordPages.moveEditedRecordsToSortedPlace({
      recordPages,
      recordPagesBeforeEdit,
      editedRecordIds: new Set(['r1', 'r2']),
      sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.ASC }],
      fields: [amountField()],
    });

    expect(moved.pages[0].data.map((movedRecord) => movedRecord.id)).toEqual(['r2', 'r1']);
  });

  it('toGridRow gives the same row for the same record object and a new row for an edited copy', () => {
    const recordPages = frozenRecordPages();
    const [first] = recordPages.pages[0].data;
    const row = tableV2GridRows.toGridRow(first);

    const edited = tableV2RecordPages.applyCellChanges({
      recordPages,
      changes: [{ rowId: 'r1', columnId: 'amount', previousValue: 1, newValue: 5 }],
      pickValue: (change) => change.newValue,
    }).pages[0].data[0];

    expect(tableV2GridRows.toGridRow(first)).toBe(row);
    expect(tableV2GridRows.toGridRow(edited)).not.toBe(row);
    expect(tableV2GridRows.toGridRow(edited).amount).toBe(5);
  });

  it('parseCellValueForGrid gives the option name and a real number, as the server returns them', () => {
    const status: TableV2FieldResponse = {
      ...amountField(),
      id: 'f2',
      externalId: 'status',
      name: 'Status',
      type: FieldType.STATIC_DROPDOWN,
      options: [{ id: 'opt_open', value: 'Open', color: null }],
    };
    expect(tableV2GridRows.parseCellValueForGrid({ field: status, value: ' oPEN ' })).toBe('Open');
    expect(tableV2GridRows.parseCellValueForGrid({ field: status, value: 'Missing' })).toBeNull();
    expect(tableV2GridRows.parseCellValueForGrid({ field: amountField(), value: '5' })).toBe(5);
    expect(tableV2GridRows.parseCellValueForGrid({ field: amountField(), value: undefined })).toBeNull();
  });
});

function frozenRecordPages() {
  return deepFreeze({
    pages: [{ data: [record({ id: 'r1', amount: 1 }), record({ id: 'r2', amount: 2 })], next: null, previous: null }],
    pageParams: [undefined],
  });
}

function record({ id, amount }: { id: string; amount: number }): TableV2Record {
  return { id, created: '2026-12-07T00:00:00.000Z', updated: '2026-12-07T00:00:00.000Z', fields: { amount } };
}

function amountField(): TableV2FieldResponse {
  return {
    id: 'f1',
    created: '2026-12-07T00:00:00.000Z',
    updated: '2026-12-07T00:00:00.000Z',
    tableId: 't1',
    externalId: 'amount',
    name: 'Amount',
    type: FieldType.NUMBER,
    description: null,
    position: 0,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
