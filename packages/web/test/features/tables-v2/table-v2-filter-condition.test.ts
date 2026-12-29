import {
  FieldType,
  TableV2FieldResponse,
  TableV2FilterCondition,
  TableV2FilterOperator,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { tableV2FilterCondition } from '@/features/tables-v2/lib/table-v2-filter-condition';

describe('tableV2FilterCondition.acceptsValue', () => {
  it('compares text without case unless the operator matches case', () => {
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EQ, value: 'Ann' }, value: 'ann' })).toBe(true);
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EQ_MATCH_CASE, value: 'Ann' }, value: 'ann' })).toBe(false);
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.STARTS_WITH, value: 'AN' }, value: 'anna' })).toBe(true);
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.ENDS_WITH_MATCH_CASE, value: 'NA' }, value: 'anna' })).toBe(false);
  });

  it('trims the filter value but not the record value', () => {
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EQ, value: ' ann ' }, value: 'ann' })).toBe(true);
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EQ, value: 'ann' }, value: ' ann ' })).toBe(false);
  });

  it('accepts an empty value for every negative operator', () => {
    const negativeConditions: TableV2FilterCondition[] = [
      { fieldExternalId: 'f', operator: TableV2FilterOperator.NEQ, value: 'ann' },
      { fieldExternalId: 'f', operator: TableV2FilterOperator.NOT_CO, value: 'ann' },
      { fieldExternalId: 'f', operator: TableV2FilterOperator.NOT_EXISTS },
    ];
    expect(negativeConditions.every((condition) => accepts({ field: TEXT, condition, value: null }))).toBe(true);
    expect(negativeConditions.every((condition) => accepts({ field: TEXT, condition, value: '' }))).toBe(true);
    expect(accepts({ field: DROPDOWN, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.NONE_OF, value: ['Done'] }, value: null })).toBe(true);
    expect(accepts({ field: NUMBER, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.NEQ, value: '5' }, value: null })).toBe(true);
  });

  it('rejects an empty value for every positive operator', () => {
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.CO, value: 'ann' }, value: null })).toBe(false);
    expect(accepts({ field: TEXT, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EXISTS }, value: '' })).toBe(false);
    expect(accepts({ field: NUMBER, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.LT, value: '5' }, value: null })).toBe(false);
  });

  it('matches a Dropdown value through the option it names', () => {
    expect(accepts({ field: DROPDOWN, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.ANY_OF, value: ['done'] }, value: 'Done' })).toBe(true);
    expect(accepts({ field: DROPDOWN, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.ANY_OF_MATCH_CASE, value: ['done'] }, value: 'Done' })).toBe(false);
    expect(accepts({ field: DROPDOWN, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.NONE_OF, value: ['Done'] }, value: 'todo' })).toBe(true);
    expect(accepts({ field: DROPDOWN, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EXISTS }, value: 'Archived' })).toBe(false);
  });

  it('compares numbers and dates by value', () => {
    expect(accepts({ field: NUMBER, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.GT, value: '5' }, value: 6 })).toBe(true);
    expect(accepts({ field: NUMBER, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.GT, value: '5' }, value: 5 })).toBe(false);
    expect(accepts({ field: DATE, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.LTE, value: '2026-12-12' }, value: '2026-12-12' })).toBe(true);
    expect(accepts({ field: DATETIME, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.LT, value: '2026-12-13T00:00:00.000Z' }, value: '2026-12-12T23:59:59.000Z' })).toBe(true);
  });

  it('rejects a filter value the server cannot read', () => {
    expect(accepts({ field: NUMBER, condition: { fieldExternalId: 'f', operator: TableV2FilterOperator.EQ, value: 'five' }, value: 5 })).toBe(false);
  });
});

function accepts(params: { field: TableV2FieldResponse; condition: TableV2FilterCondition; value: unknown }) {
  return tableV2FilterCondition.acceptsValue(params);
}

function fieldBase() {
  return { id: 'f', created: '', updated: '', tableId: 't', externalId: 'f', name: 'f', description: null, position: 0 };
}

const TEXT: TableV2FieldResponse = { ...fieldBase(), type: FieldType.TEXT };
const NUMBER: TableV2FieldResponse = { ...fieldBase(), type: FieldType.NUMBER };
const DATE: TableV2FieldResponse = { ...fieldBase(), type: FieldType.DATE };
const DATETIME: TableV2FieldResponse = { ...fieldBase(), type: FieldType.DATETIME };
const DROPDOWN: TableV2FieldResponse = {
  ...fieldBase(),
  type: FieldType.STATIC_DROPDOWN,
  options: [
    { id: 'o1', value: 'Done', color: null },
    { id: 'o2', value: 'Todo', color: null },
  ],
};
