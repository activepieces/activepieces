import {
  FieldType,
  TABLE_V2_FILTER_LIMITS,
  TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE,
  TableV2FieldResponse,
  tableV2FilterGroup,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';

import {
  tableV2Filters,
  TableV2ViewFilter,
  TableV2ViewFilters,
} from '@/features/tables-v2/lib/table-v2-filters';

describe('tableV2Filters', () => {
  it('sends only complete filters, all in one AND group', () => {
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: simpleOnly([
          { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
          { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: '  ' },
          { fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Done'] },
          { fieldExternalId: 'due', operator: TableV2FilterOperator.NOT_EXISTS, value: null },
        ]),
      }),
    ).toEqual({
      operator: TableV2FilterGroupOperator.AND,
      items: [
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        { fieldExternalId: 'status', operator: TableV2FilterOperator.NONE_OF, value: ['Done'] },
        { fieldExternalId: 'due', operator: TableV2FilterOperator.NOT_EXISTS },
      ],
    });
  });

  it('sends no filters when no filter is complete', () => {
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: simpleOnly([
          { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: [] },
        ]),
      }),
    ).toBeUndefined();
  });

  it('skips a filter on a Field that was deleted', () => {
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: simpleOnly([
          { fieldExternalId: 'deleted', operator: TableV2FilterOperator.CO, value: 'x' },
        ]),
      }),
    ).toBeUndefined();
  });

  it('turns a day on a Date and time Field into the whole day', () => {
    const start = dayjs('2026-12-12').startOf('day');
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: simpleOnly([
          { fieldExternalId: 'at', operator: TableV2FilterOperator.EQ, value: '2026-12-12' },
        ]),
      }),
    ).toEqual({
      operator: TableV2FilterGroupOperator.AND,
      items: [
        { fieldExternalId: 'at', operator: TableV2FilterOperator.GTE, value: start.toISOString() },
        { fieldExternalId: 'at', operator: TableV2FilterOperator.LT, value: start.add(1, 'day').toISOString() },
      ],
    });
  });

  it('joins the simple filters and the advanced filter with AND, and drops groups with one item or none', () => {
    const ann = { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' };
    const done = { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Done'] };
    const big = { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' };
    const empty = { fieldExternalId: 'amount', operator: TableV2FilterOperator.EQ, value: null };
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: {
          simple: [ann],
          advanced: {
            operator: TableV2FilterGroupOperator.OR,
            items: [
              done,
              { operator: TableV2FilterGroupOperator.AND, items: [big, empty] },
              { operator: TableV2FilterGroupOperator.AND, items: [] },
            ],
          },
        },
      }),
    ).toEqual({
      operator: TableV2FilterGroupOperator.AND,
      items: [
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        {
          operator: TableV2FilterGroupOperator.OR,
          items: [
            { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Done'] },
            { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' },
          ],
        },
      ],
    });
    expect(
      tableV2Filters.toRequestFilters({
        fields: FIELDS,
        filters: { simple: [], advanced: { operator: TableV2FilterGroupOperator.OR, items: [done, big] } },
      }),
    ).toEqual({
      operator: TableV2FilterGroupOperator.OR,
      items: [
        { fieldExternalId: 'status', operator: TableV2FilterOperator.ANY_OF, value: ['Done'] },
        { fieldExternalId: 'amount', operator: TableV2FilterOperator.GT, value: '5' },
      ],
    });
  });

  it('keeps a whole-day range together inside an OR group, within the depth limit', () => {
    const start = dayjs('2026-12-12').startOf('day');
    const request = tableV2Filters.toRequestFilters({
      fields: FIELDS,
      filters: {
        simple: [{ fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' }],
        advanced: {
          operator: TableV2FilterGroupOperator.AND,
          items: [
            {
              operator: TableV2FilterGroupOperator.OR,
              items: [
                { fieldExternalId: 'at', operator: TableV2FilterOperator.EQ, value: '2026-12-12' },
                { fieldExternalId: 'due', operator: TableV2FilterOperator.NOT_EXISTS, value: null },
              ],
            },
          ],
        },
      },
    });
    expect(request).toEqual({
      operator: TableV2FilterGroupOperator.AND,
      items: [
        { fieldExternalId: 'name', operator: TableV2FilterOperator.CO, value: 'ann' },
        {
          operator: TableV2FilterGroupOperator.OR,
          items: [
            {
              operator: TableV2FilterGroupOperator.AND,
              items: [
                { fieldExternalId: 'at', operator: TableV2FilterOperator.GTE, value: start.toISOString() },
                { fieldExternalId: 'at', operator: TableV2FilterOperator.LT, value: start.add(1, 'day').toISOString() },
              ],
            },
            { fieldExternalId: 'due', operator: TableV2FilterOperator.NOT_EXISTS },
          ],
        },
      ],
    });
    expect(request && tableV2FilterGroup.depthOf(request)).toBeLessThanOrEqual(TABLE_V2_FILTER_LIMITS.maxDepth);
  });

  it('offers only operators the server accepts for each Field type', () => {
    for (const type of Object.values(FieldType)) {
      const offered = tableV2Filters.listOperatorsForFieldType(type);
      expect(offered.length).toBeGreaterThan(0);
      expect(offered.every((operator) => TABLE_V2_FILTER_OPERATORS_BY_FIELD_TYPE[type].includes(operator))).toBe(true);
    }
  });
});

function simpleOnly(simple: TableV2ViewFilter[]): TableV2ViewFilters {
  return { simple, advanced: null };
}

function fieldBase({ externalId }: { externalId: string }) {
  return { id: externalId, created: '', updated: '', tableId: 't', externalId, name: externalId, description: null, position: 0 };
}

const FIELDS: TableV2FieldResponse[] = [
  { ...fieldBase({ externalId: 'name' }), type: FieldType.TEXT },
  { ...fieldBase({ externalId: 'amount' }), type: FieldType.NUMBER },
  { ...fieldBase({ externalId: 'due' }), type: FieldType.DATE },
  { ...fieldBase({ externalId: 'at' }), type: FieldType.DATETIME },
  { ...fieldBase({ externalId: 'status' }), type: FieldType.STATIC_DROPDOWN, options: [] },
];

describe('tableV2Filters.updateFiltersForOptionNameChanges', () => {
  const changes = {
    fieldExternalId: 'status',
    renamedOptionNames: new Map([['Open', 'New']]),
    deletedOptionNames: new Set(['Done']),
  };

  it('renames option names and takes deleted options out of a filter', () => {
    const openFilter = {
      fieldExternalId: 'status',
      operator: TableV2FilterOperator.ANY_OF,
      value: ['Open'],
    };
    const openOrDoneFilter = {
      fieldExternalId: 'status',
      operator: TableV2FilterOperator.NONE_OF,
      value: ['Open', 'Done'],
    };

    expect(
      tableV2Filters.updateFiltersForOptionNameChanges({
        filters: {
          simple: [openFilter, openOrDoneFilter],
          advanced: {
            operator: TableV2FilterGroupOperator.AND,
            items: [openOrDoneFilter, openFilter],
          },
        },
        changes,
      }),
    ).toEqual({
      simple: [
        { ...openFilter, value: ['New'] },
        { ...openOrDoneFilter, value: ['New'] },
      ],
      advanced: {
        operator: TableV2FilterGroupOperator.AND,
        items: [
          { ...openOrDoneFilter, value: ['New'] },
          { ...openFilter, value: ['New'] },
        ],
      },
    });
  });

  it('removes a filter when all of its options were deleted', () => {
    const doneFilter = {
      fieldExternalId: 'status',
      operator: TableV2FilterOperator.ANY_OF,
      value: ['Done'],
    };

    expect(
      tableV2Filters.updateFiltersForOptionNameChanges({
        filters: {
          simple: [doneFilter],
          advanced: {
            operator: TableV2FilterGroupOperator.AND,
            items: [doneFilter],
          },
        },
        changes,
      }),
    ).toEqual({
      simple: [],
      advanced: { operator: TableV2FilterGroupOperator.AND, items: [] },
    });
  });
});
