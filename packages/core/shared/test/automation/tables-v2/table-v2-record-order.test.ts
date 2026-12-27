import { describe, expect, it } from 'vitest'
import { FieldType, TableV2FieldResponse, TableV2Record, tableV2RecordOrder, TableV2SortOrder } from '../../../src'

describe('tableV2RecordOrder.moveEditedRecordsToSortedPlace', () => {
  it('moves an edited record to its sorted place among the loaded records', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } }), record({ id: 'c', fields: { score: 3 } }), record({ id: 'd', fields: { score: 5 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', nextPageStartsAfter: records[3] })).toEqual(['b', 'c', 'd']);
    expect(idsAfterEdit({ records: [record({ id: 'a', fields: { score: 4 } }), ...records.slice(1)], edited: ['a'], fieldId: 'score', nextPageStartsAfter: records[3] })).toEqual(['b', 'c', 'a', 'd']);
  });

  it('keeps a record that moves past the last loaded record when no more records exist', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', nextPageStartsAfter: null })).toEqual(['b', 'a']);
  });

  it('keeps edited records that still sort before the next page, even when every loaded record is edited', () => {
    const beforeEdit = [record({ id: 'a', fields: { score: 1 } }), record({ id: 'b', fields: { score: 2 } }), record({ id: 'c', fields: { score: 3 } })];
    const afterEdit = [record({ id: 'a', fields: { score: 3 } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } })];
    expect(idsAfterEdit({ records: afterEdit, edited: ['a', 'b', 'c'], fieldId: 'score', nextPageStartsAfter: beforeEdit[2] })).toEqual(['b', 'c', 'a']);
  });

  it('keeps the last loaded record while it sorts before the next page, and drops it once it sorts past', () => {
    const beforeEdit = [record({ id: 'a', fields: { score: 1 } }), record({ id: 'b', fields: { score: 2 } }), record({ id: 'c', fields: { score: 3 } })];
    const lastEditedTo = (score: number) => [...beforeEdit.slice(0, 2), record({ id: 'c', fields: { score } })];
    expect(idsAfterEdit({ records: lastEditedTo(2.5), edited: ['c'], fieldId: 'score', nextPageStartsAfter: beforeEdit[2] })).toEqual(['a', 'b', 'c']);
    expect(idsAfterEdit({ records: lastEditedTo(4), edited: ['c'], fieldId: 'score', nextPageStartsAfter: beforeEdit[2] })).toEqual(['a', 'b']);
  });

  it('puts empty values last in both orders', () => {
    const records = [record({ id: 'a', fields: { score: null } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', nextPageStartsAfter: null })).toEqual(['b', 'c', 'a']);
    const descending = [record({ id: 'a', fields: { score: null } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'b', fields: { score: 1 } })];
    expect(idsAfterEdit({ records: descending, edited: ['a'], fieldId: 'score', nextPageStartsAfter: null, order: TableV2SortOrder.DESC })).toEqual(['c', 'b', 'a']);
  });

  it('places an edited record with a value before the empty values in both orders', () => {
    const records = [record({ id: 'e', fields: { score: 0 } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'n', fields: { score: null } })];
    expect(idsAfterEdit({ records: [record({ id: 'e', fields: { score: 5 } }), ...records.slice(1)], edited: ['e'], fieldId: 'score', nextPageStartsAfter: null })).toEqual(['b', 'c', 'e', 'n']);
    const descending = [record({ id: 'e', fields: { score: 0 } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'n', fields: { score: null } })];
    expect(idsAfterEdit({ records: descending, edited: ['e'], fieldId: 'score', nextPageStartsAfter: descending[3], order: TableV2SortOrder.DESC })).toEqual(['c', 'b', 'e', 'n']);
  });

  it('sorts text with numbers in number order', () => {
    const records = [record({ id: 'a', fields: { name: 'Row 2' } }), record({ id: 'b', fields: { name: 'Row 1' } }), record({ id: 'c', fields: { name: 'Row 10' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'name', nextPageStartsAfter: null })).toEqual(['b', 'a', 'c']);
  });

  it('sorts a Dropdown by option position, not by name', () => {
    const records = [record({ id: 'a', fields: { status: 'Alpha' } }), record({ id: 'b', fields: { status: 'Zulu' } }), record({ id: 'c', fields: { status: 'Mike' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'status', nextPageStartsAfter: null })).toEqual(['b', 'c', 'a']);
  });
});

function idsAfterEdit({
  records,
  edited,
  fieldId,
  nextPageStartsAfter,
  order = TableV2SortOrder.ASC,
}: {
  records: TableV2Record[];
  edited: string[];
  fieldId: string;
  nextPageStartsAfter: TableV2Record | null;
  order?: TableV2SortOrder;
}): string[] {
  return tableV2RecordOrder
    .moveEditedRecordsToSortedPlace({
      loadedRecordsFromServer: records,
      editedRecordIds: new Set(edited),
      sort: [{ fieldExternalId: fieldId, order }],
      fields: FIELDS,
      nextPageStartsAfter,
    })
    .map((movedRecord) => movedRecord.id);
}

function record({
  id,
  fields,
}: {
  id: string;
  fields: Record<string, unknown>;
}): TableV2Record {
  return { id, created: '', updated: '', fields };
}

function field({
  externalId,
  position,
}: {
  externalId: string;
  position: number;
}) {
  return {
    id: externalId,
    created: '',
    updated: '',
    tableId: 't',
    externalId,
    name: externalId,
    description: null,
    position,
  };
}

const FIELDS: TableV2FieldResponse[] = [
  { ...field({ externalId: 'score', position: 0 }), type: FieldType.NUMBER },
  { ...field({ externalId: 'name', position: 1 }), type: FieldType.TEXT },
  {
    ...field({ externalId: 'status', position: 2 }),
    type: FieldType.STATIC_DROPDOWN,
    options: [
      { id: 'z', value: 'Zulu', color: null },
      { id: 'm', value: 'Mike', color: null },
      { id: 'a', value: 'Alpha', color: null },
    ],
  },
];
