import { describe, expect, test } from 'vitest';
import { tablesCommon } from '../src/lib/common';

const selectField = { id: 'fld_p', name: 'Priority', externalId: 'priority', type: 'STATIC_DROPDOWN', tableId: 'tbl_1', created: '', updated: '', projectId: 'p', data: { options: [{ value: '1' }, { value: 'High' }, { value: 'true' }] } };
const dateField = { id: 'fld_d', name: 'Due', externalId: 'due', type: 'DATETIME', tableId: 'tbl_1', created: '', updated: '', projectId: 'p' };

describe('preflight round 1', () => {
  test('a number or boolean Single Select value matches the option with the same text', () => {
    expect(tablesCommon.parseCellValue({ field: selectField, value: 1 })).toBe('1');
    expect(tablesCommon.parseCellValue({ field: selectField, value: true })).toBe('true');
    expect(tablesCommon.parseCellValue({ field: selectField, value: ' High ' })).toBe('High');
    expect(() => tablesCommon.parseCellValue({ field: selectField, value: 'high' })).toThrow('Single Select');
  });

  test('an hour-only zone offset is accepted', () => {
    expect(tablesCommon.parseCellValue({ field: dateField, value: '2024-12-31T10:00+05' })).toBe('2024-12-31T10:00+05:00');
    expect(() => tablesCommon.parseCellValue({ field: dateField, value: '31/12/2024' })).toThrow('ISO 8601');
  });
});
