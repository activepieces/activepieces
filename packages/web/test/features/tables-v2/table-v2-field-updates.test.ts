// @vitest-environment jsdom
import {
  ColorName,
  FieldType,
  TableV2FieldResponse,
  TableV2SortOrder,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { tableV2FieldUpdates } from '@/features/tables-v2/lib/table-v2-field-updates';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

describe('tableV2FieldUpdates.isSortedBy', () => {
  const sortedByName = [
    'tables-v2',
    'records',
    'table',
    { sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }] },
  ];

  it('is true when the view is sorted by the Field', () => {
    expect(
      tableV2FieldUpdates.isSortedBy({
        queryKey: sortedByName,
        fieldExternalId: 'name',
      }),
    ).toBe(true);
  });

  it('is false when the view is sorted by another Field', () => {
    expect(
      tableV2FieldUpdates.isSortedBy({
        queryKey: sortedByName,
        fieldExternalId: 'age',
      }),
    ).toBe(false);
  });

  it('reads the sort of a view records key', () => {
    expect(
      tableV2FieldUpdates.isSortedBy({
        queryKey: tablesV2QueryKeys.viewRecords({
          tableExternalId: 'table',
          sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
          filters: undefined,
        }),
        fieldExternalId: 'name',
      }),
    ).toBe(true);
  });

  it('is false when the key has no view object', () => {
    expect(
      tableV2FieldUpdates.isSortedBy({
        queryKey: ['tables-v2', 'records', 'table'],
        fieldExternalId: 'name',
      }),
    ).toBe(false);
  });
});

describe('tableV2FieldUpdates.buildUndoFieldUpdateRequest', () => {
  it('puts back only the values the update changed', () => {
    const undoRequest = tableV2FieldUpdates.buildUndoFieldUpdateRequest({
      field: TEXT_FIELD,
      request: { type: FieldType.TEXT, name: 'Full name' },
    });

    expect(undoRequest).toEqual({ type: FieldType.TEXT, name: 'Name' });
  });

  it('puts back the description, also when it was empty', () => {
    const undoRequest = tableV2FieldUpdates.buildUndoFieldUpdateRequest({
      field: TEXT_FIELD,
      request: { type: FieldType.TEXT, description: 'Who signed up' },
    });

    expect(undoRequest).toEqual({ type: FieldType.TEXT, description: null });
  });

  it('puts back the whole option list, with the ids of removed options, so the server can restore them', () => {
    const undoRequest = tableV2FieldUpdates.buildUndoFieldUpdateRequest({
      field: DROPDOWN_FIELD,
      request: {
        type: FieldType.STATIC_DROPDOWN,
        settings: {
          options: [{ id: 'opt_open', value: 'Open', color: ColorName.BLUE }],
        },
      },
    });

    expect(undoRequest).toEqual({
      type: FieldType.STATIC_DROPDOWN,
      settings: { options: DROPDOWN_FIELD.options },
    });
  });
});

describe('tableV2FieldUpdates.applyFieldUpdateRequest', () => {
  it('keeps an option color the request leaves out', () => {
    const field = tableV2FieldUpdates.applyFieldUpdateRequest({
      field: DROPDOWN_FIELD,
      request: {
        type: FieldType.STATIC_DROPDOWN,
        settings: {
          options: [
            { id: 'opt_open', value: 'Opened' },
            DROPDOWN_FIELD.options[1],
          ],
        },
      },
    });

    expect(field).toMatchObject({
      options: [
        { id: 'opt_open', value: 'Opened', color: ColorName.BLUE },
        DROPDOWN_FIELD.options[1],
      ],
    });
  });

  it('clears an option color the request sets to null', () => {
    const field = tableV2FieldUpdates.applyFieldUpdateRequest({
      field: DROPDOWN_FIELD,
      request: {
        type: FieldType.STATIC_DROPDOWN,
        settings: {
          options: [
            { id: 'opt_open', value: 'Open', color: null },
            DROPDOWN_FIELD.options[1],
          ],
        },
      },
    });

    expect(field).toMatchObject({
      options: [
        { id: 'opt_open', value: 'Open', color: null },
        DROPDOWN_FIELD.options[1],
      ],
    });
  });
});

describe('tableV2FieldUpdates.didOptionsGetAddedDeletedOrRenamed', () => {
  it('is true when undo of a delete brings an option back', () => {
    const fieldAfterDelete: DropdownField = {
      ...DROPDOWN_FIELD,
      options: [DROPDOWN_FIELD.options[0]],
    };

    expect(
      tableV2FieldUpdates.didOptionsGetAddedDeletedOrRenamed({
        field: fieldAfterDelete,
        request: {
          type: FieldType.STATIC_DROPDOWN,
          settings: { options: DROPDOWN_FIELD.options },
        },
      }),
    ).toBe(true);
  });

  it('is false when only a color changes', () => {
    expect(
      tableV2FieldUpdates.didOptionsGetAddedDeletedOrRenamed({
        field: DROPDOWN_FIELD,
        request: {
          type: FieldType.STATIC_DROPDOWN,
          settings: {
            options: [
              DROPDOWN_FIELD.options[0],
              { ...DROPDOWN_FIELD.options[1], color: ColorName.RED },
            ],
          },
        },
      }),
    ).toBe(false);
  });
});

describe('tableV2FieldUpdates.findRenamedOrDeletedOptionNames', () => {
  it('lists renamed and removed option names', () => {
    expect(
      tableV2FieldUpdates.findRenamedOrDeletedOptionNames({
        field: DROPDOWN_FIELD,
        request: {
          type: FieldType.STATIC_DROPDOWN,
          settings: {
            options: [{ ...DROPDOWN_FIELD.options[0], value: 'New' }],
          },
        },
      }),
    ).toEqual({
      fieldExternalId: 'status',
      renamedOptionNames: new Map([['Open', 'New']]),
      deletedOptionNames: new Set(['Done']),
    });
  });
});

const TEXT_FIELD: TableV2FieldResponse = {
  id: 'fld_name',
  created: '2026-12-01T00:00:00.000Z',
  updated: '2026-12-01T00:00:00.000Z',
  tableId: 'tbl_1',
  externalId: 'name',
  name: 'Name',
  type: FieldType.TEXT,
  description: null,
  position: 0,
};

const DROPDOWN_FIELD: DropdownField = {
  ...TEXT_FIELD,
  id: 'fld_status',
  externalId: 'status',
  name: 'Status',
  type: FieldType.STATIC_DROPDOWN,
  options: [
    { id: 'opt_open', value: 'Open', color: ColorName.BLUE },
    { id: 'opt_done', value: 'Done', color: ColorName.GREEN },
  ],
};

type DropdownField = Extract<
  TableV2FieldResponse,
  { type: FieldType.STATIC_DROPDOWN }
>;
