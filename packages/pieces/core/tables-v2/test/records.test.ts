/// <reference types="vitest/globals" />

import { FieldType } from '@activepieces/pieces-framework';
import { tablesV2Records } from '../src/lib/common/records';

const FIELDS = [
  { id: 'f1', created: 'c', updated: 'u', tableId: 't1', externalId: 'name', name: 'Name', type: FieldType.TEXT, position: 0 },
  { id: 'f2', created: 'c', updated: 'u', tableId: 't1', externalId: 'amount', name: 'Amount', type: FieldType.NUMBER, position: 1 },
];

describe('Download Table CSV', () => {
  test('writes a header of Field names, quotes cells with commas, quotes or new lines, and leaves empty values blank', () => {
    const csv = tablesV2Records.convertRecordsToCsv({
      fields: FIELDS,
      records: [
        { id: 'r1', created: 'c', updated: 'u', fields: { name: 'Ada, "the first"', amount: 3 } },
        { id: 'r2', created: 'c', updated: 'u', fields: { name: 'line\nbreak', amount: null } },
      ],
    });

    expect(csv).toBe('Name,Amount\n"Ada, ""the first""",3\n"line\nbreak",');
  });
});
