import { describe, expect, it } from 'vitest'
import { FieldType, TableV2FieldResponse, TableV2Record, tableV2RecordOrder, TableV2SortOrder } from '../../../src'

describe('tableV2RecordOrder.moveEditedRecords', () => {
  it('moves an edited record to its sorted place among the loaded records', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } }), record({ id: 'c', fields: { score: 3 } }), record({ id: 'd', fields: { score: 5 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasMoreRecords: true })).toEqual(['b', 'c', 'd']);
    expect(idsAfterEdit({ records: [record({ id: 'a', fields: { score: 4 } }), ...records.slice(1)], edited: ['a'], fieldId: 'score', hasMoreRecords: true })).toEqual(['b', 'c', 'a', 'd']);
  });

  it('keeps a record that moves past the last loaded record when no more records exist', () => {
    const records = [record({ id: 'a', fields: { score: 99 } }), record({ id: 'b', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasMoreRecords: false })).toEqual(['b', 'a']);
  });

  it('puts empty values first in ascending order and last in descending order', () => {
    const records = [record({ id: 'a', fields: { score: null } }), record({ id: 'b', fields: { score: 1 } }), record({ id: 'c', fields: { score: 2 } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'score', hasMoreRecords: false })).toEqual(['a', 'b', 'c']);
    const descending = [record({ id: 'a', fields: { score: null } }), record({ id: 'c', fields: { score: 2 } }), record({ id: 'b', fields: { score: 1 } })];
    expect(idsAfterEdit({ records: descending, edited: ['a'], fieldId: 'score', hasMoreRecords: false, order: TableV2SortOrder.DESC })).toEqual(['c', 'b', 'a']);
  });

  it('sorts text with numbers in number order', () => {
    const records = [record({ id: 'a', fields: { name: 'Row 2' } }), record({ id: 'b', fields: { name: 'Row 1' } }), record({ id: 'c', fields: { name: 'Row 10' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'name', hasMoreRecords: false })).toEqual(['b', 'a', 'c']);
  });

  it('sorts a Dropdown by option position, not by name', () => {
    const records = [record({ id: 'a', fields: { status: 'Alpha' } }), record({ id: 'b', fields: { status: 'Zulu' } }), record({ id: 'c', fields: { status: 'Mike' } })];
    expect(idsAfterEdit({ records, edited: ['a'], fieldId: 'status', hasMoreRecords: false })).toEqual(['b', 'c', 'a']);
  });
});

function idsAfterEdit({
  records,
  edited,
  fieldId,
  hasMoreRecords,
  order = TableV2SortOrder.ASC,
}: {
  records: TableV2Record[];
  edited: string[];
  fieldId: string;
  hasMoreRecords: boolean;
  order?: TableV2SortOrder;
}): string[] {
  return tableV2RecordOrder
    .moveEditedRecords({
      records,
      editedRecordIds: new Set(edited),
      sort: [{ fieldExternalId: fieldId, order }],
      fields: FIELDS,
      hasMoreRecords,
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
