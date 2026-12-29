import {
  FieldType,
  TableV2FieldResponse,
  TableV2FilterCondition,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { tableV2NewRecordFields } from '@/features/tables-v2/lib/table-v2-new-record-fields';

describe('tableV2NewRecordFields.toNewRecordFields', () => {
  it('fills a value that every AND filter accepts', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' },
        { fieldExternalId: 'due', operator: TableV2FilterOperator.LT, value: '2026-12-12' },
        { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Done', 'Todo'] },
      ]),
    ).toEqual({
      fields: { name: 'ann', amount: 6, due: '2026-12-11', status: 'Done' },
      matchesFilters: true,
    });
  });

  it('uses the filter value for >=, <= and the value minus one for <', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.LT, value: '5' },
        { fieldExternalId: 'due', operator: TableV2FilterOperator.GTE, value: '2026-12-12' },
      ]),
    ).toEqual({ fields: { amount: 4, due: '2026-12-12' }, matchesFilters: true });
    expect(
      newRecordFields([{ fieldExternalId: 'amount', operator: TableV2FilterOperator.LTE, value: '5' }]),
    ).toEqual({ fields: { amount: 5 }, matchesFilters: true });
  });

  it('fills a Date and time Field from the whole-day range of one day', () => {
    const start = '2026-12-12T00:00:00.000Z';
    expect(
      newRecordFields([
        { fieldExternalId: 'at', operator: TableV2FilterOperator.GTE, value: start },
        { fieldExternalId: 'at', operator: TableV2FilterOperator.LT, value: '2026-12-13T00:00:00.000Z' },
      ]),
    ).toEqual({ fields: { at: start }, matchesFilters: true });
  });

  it('leaves the Field empty when an empty value already matches', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'ann' },
        { fieldExternalId: 'name', operator: TableV2FilterOperator.NOT_CO, value: 'bob' },
        { fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Done'] },
        { fieldExternalId: 'due', operator: TableV2FilterOperator.NOT_EXISTS },
      ]),
    ).toEqual({ fields: {}, matchesFilters: true });
  });

  it('uses the first option for a Dropdown "is not empty", and gives up on other types', () => {
    expect(
      newRecordFields([{ fieldExternalId: 'status', operator: TableV2FilterOperator.EXISTS }]),
    ).toEqual({ fields: { status: 'Done' }, matchesFilters: true });
    expect(
      newRecordFields([{ fieldExternalId: 'name', operator: TableV2FilterOperator.EXISTS }]),
    ).toEqual({ fields: {}, matchesFilters: false });
  });

  it('fills the first value that every filter on the Field accepts', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' },
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.LT, value: '10' },
      ]),
    ).toEqual({ fields: { amount: 6 }, matchesFilters: true });
    expect(
      newRecordFields([
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' },
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '7' },
      ]),
    ).toEqual({ fields: { amount: 7 }, matchesFilters: true });
  });

  it('does not match when no filled value passes every filter on the Field', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '5' },
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '6' },
      ]),
    ).toEqual({ fields: { amount: 5 }, matchesFilters: false });
  });

  it('checks the filled value against the negative filters on the same Field', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        { fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'ann' },
      ]),
    ).toEqual({ fields: { name: 'ann' }, matchesFilters: false });
    expect(
      newRecordFields([
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        { fieldExternalId: 'name', operator: TableV2FilterOperator.NEQ, value: 'bob' },
      ]),
    ).toEqual({ fields: { name: 'ann' }, matchesFilters: true });
    expect(
      newRecordFields([
        { fieldExternalId: 'status', operator: TableV2FilterOperator.EXISTS },
        { fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['done'] },
      ]),
    ).toEqual({ fields: { status: 'Done' }, matchesFilters: false });
  });

  it('trims text filter values the way the server does', () => {
    expect(
      newRecordFields([
        { fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: ' ann ' },
        { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [' Todo '] },
      ]),
    ).toEqual({ fields: { name: 'ann', status: 'Todo' }, matchesFilters: true });
  });

  it('does not match a strict comparison that the filled number cannot pass', () => {
    expect(
      newRecordFields([{ fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '9007199254740992' }]),
    ).toEqual({ fields: { amount: 9007199254740992 }, matchesFilters: false });
  });

  it('fills nothing when the filters have an OR group', () => {
    expect(
      tableV2NewRecordFields.toNewRecordFields({
        fields: FIELDS,
        filters: {
          operator: TableV2FilterGroupOperator.AND,
          items: [
            { fieldExternalId: 'name', operator: TableV2FilterOperator.EQ, value: 'ann' },
            {
              operator: TableV2FilterGroupOperator.OR,
              items: [
                { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '1' },
                { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '2' },
              ],
            },
          ],
        },
      }),
    ).toEqual({ fields: {}, matchesFilters: false });
  });

  it('fills nothing and matches when there are no filters', () => {
    expect(tableV2NewRecordFields.toNewRecordFields({ fields: FIELDS, filters: undefined })).toEqual({
      fields: {},
      matchesFilters: true,
    });
  });
});

function newRecordFields(items: TableV2FilterCondition[]) {
  return tableV2NewRecordFields.toNewRecordFields({
    fields: FIELDS,
    filters: { operator: TableV2FilterGroupOperator.AND, items },
  });
}

function fieldBase({ externalId }: { externalId: string }) {
  return { id: externalId, created: '', updated: '', tableId: 't', externalId, name: externalId, description: null, position: 0 };
}

const FIELDS: TableV2FieldResponse[] = [
  { ...fieldBase({ externalId: 'name' }), type: FieldType.TEXT },
  { ...fieldBase({ externalId: 'amount' }), type: FieldType.NUMBER },
  { ...fieldBase({ externalId: 'due' }), type: FieldType.DATE },
  { ...fieldBase({ externalId: 'at' }), type: FieldType.DATETIME },
  {
    ...fieldBase({ externalId: 'status' }),
    type: FieldType.STATIC_DROPDOWN,
    options: [
      { id: 'o1', value: 'Done', color: null },
      { id: 'o2', value: 'Todo', color: null },
    ],
  },
];
