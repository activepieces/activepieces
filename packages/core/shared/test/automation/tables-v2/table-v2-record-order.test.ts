import { describe, expect, it } from 'vitest'
import { FieldType, TableV2FieldResponse, TableV2Record, tableV2RecordOrder, TableV2SortOrder } from '../../../src'

describe('tableV2RecordOrder.moveEditedRecordsToSortedPlace', () => {
  it('moves an edited record to its sorted place among the loaded records', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } }), record({ id: 'c', fields: { score: 3 } }), record({ id: 'd', fields: { score: 5 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasLoadedAllRecordsFromServer: false })).toEqual(['b', 'c', 'd']);
    expect(idsAfterEdit({ records: [record({ id: 'a', fields: { score: 4 } }), ...records.slice(1)], edited: ['a'], fieldId: 'score', hasLoadedAllRecordsFromServer: false })).toEqual(['b', 'c', 'a', 'd']);
  });

  it('keeps a record that moves past the last loaded record when no more records exist', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasLoadedAllRecordsFromServer: true })).toEqual(['b', 'a']);
  });

  it('puts empty values last in both orders', () => {
    const records = [record({ id: 'a', fields: { score: null } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasLoadedAllRecordsFromServer: true })).toEqual(['b', 'c', 'a']);
    const descending = [record({ id: 'a', fields: { score: null } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'b', fields: { score: 1 } })];
    expect(idsAfterEdit({ records: descending, edited: ['a'], fieldId: 'score', hasLoadedAllRecordsFromServer: true, order: TableV2SortOrder.DESC })).toEqual(['c', 'b', 'a']);
  });

  it('places an edited record with a value before the empty values in both orders', () => {
    const records = [record({ id: 'e', fields: { score: 0 } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'n', fields: { score: null } })];
    expect(idsAfterEdit({ records: [record({ id: 'e', fields: { score: 5 } }), ...records.slice(1)], edited: ['e'], fieldId: 'score', hasLoadedAllRecordsFromServer: true })).toEqual(['b', 'c', 'e', 'n']);
    const descending = [record({ id: 'e', fields: { score: 0 } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'n', fields: { score: null } })];
    expect(idsAfterEdit({ records: descending, edited: ['e'], fieldId: 'score', hasLoadedAllRecordsFromServer: false, order: TableV2SortOrder.DESC })).toEqual(['c', 'b', 'e', 'n']);
  });

  it('sorts text with numbers in number order', () => {
    const records = [record({ id: 'a', fields: { name: 'Row 2' } }), record({ id: 'b', fields: { name: 'Row 1' } }), record({ id: 'c', fields: { name: 'Row 10' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'name', hasLoadedAllRecordsFromServer: true })).toEqual(['b', 'a', 'c']);
  });

  it('sorts a Dropdown by option position, not by name', () => {
    const records = [record({ id: 'a', fields: { status: 'Alpha' } }), record({ id: 'b', fields: { status: 'Zulu' } }), record({ id: 'c', fields: { status: 'Mike' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'status', hasLoadedAllRecordsFromServer: true })).toEqual(['b', 'c', 'a']);
  });
});

function idsAfterEdit({
  records,
  edited,
  fieldId,
  hasLoadedAllRecordsFromServer,
  order = TableV2SortOrder.ASC,
}: {
  records: TableV2Record[];
  edited: string[];
  fieldId: string;
  hasLoadedAllRecordsFromServer: boolean;
  order?: TableV2SortOrder;
}): string[] {
  return tableV2RecordOrder
    .moveEditedRecordsToSortedPlace({
      loadedRecordsFromServer: records,
      editedRecordIds: new Set(edited),
      sort: [{ fieldExternalId: fieldId, order }],
      fields: FIELDS,
      hasLoadedAllRecordsFromServer,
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
