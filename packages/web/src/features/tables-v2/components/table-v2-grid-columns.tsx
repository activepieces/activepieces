import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  TableV2SortKey,
  TableV2SortOrder,
  tableV2Values,
} from '@activepieces/shared';
import {
  ColumnDef,
  ColumnPinningState,
  ColumnSizingState,
  ColumnSort,
  ColumnVisibilityState,
  functionalUpdate,
  Subscribe,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { useMemo, useState } from 'react';

import { useDebouncedCallback } from '@/components/custom/data-grid/hooks/use-debounced-callback';
import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { Checkbox } from '@/components/ui/checkbox';

import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import { tableV2ViewState } from '../lib/table-v2-view-state';

import { TableV2FieldMenu } from './table-v2-field-menu';
import {
  TableV2AddFieldButton,
  TableV2InsertFieldHeader,
} from './table-v2-new-field-form';
import { TableV2OptionBadge } from './table-v2-option-badge';
import { TableV2OptionPicker } from './table-v2-option-picker';

function useColumnLayout({
  tableExternalId,
  fields,
  canEditTable,
}: {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
  canEditTable: boolean;
}) {
  const fieldInsert = tablesV2UiHooks.useOpenFieldInsert({ tableExternalId });
  const { hiddenFieldIds, setHiddenFieldIds } =
    tablesV2UiHooks.useHiddenFieldIds({ tableExternalId, fields });
  const columnVisibility: ColumnVisibilityState = useMemo(
    () => Object.fromEntries(hiddenFieldIds.map((fieldId) => [fieldId, false])),
    [hiddenFieldIds],
  );
  const { pinnedFieldIds, setPinnedFieldIds } =
    tablesV2UiHooks.usePinnedFieldIds({ tableExternalId });
  const columnPinning: ColumnPinningState = useMemo(() => {
    const knownFieldIds = new Set(fields.map((field) => field.externalId));
    const endPinnedFieldIds =
      pinnedFieldIds.end?.filter((fieldId) => knownFieldIds.has(fieldId)) ?? [];
    return {
      start: [
        SELECT_COLUMN_ID,
        ...(pinnedFieldIds.start?.filter((fieldId) =>
          knownFieldIds.has(fieldId),
        ) ?? []),
      ],
      end:
        endPinnedFieldIds.length > 0
          ? [...endPinnedFieldIds, ADD_FIELD_COLUMN_ID]
          : [],
    };
  }, [fields, pinnedFieldIds]);
  const { unwrappedFieldIds } = tablesV2UiHooks.useUnwrappedFieldIds({
    tableExternalId,
  });
  const columns = useMemo(() => {
    const fieldColumns = fields.map((field) =>
      toColumn({
        field,
        fields,
        tableExternalId,
        wrap: !unwrappedFieldIds.includes(field.externalId),
        canEditTable,
      }),
    );
    return [
      ...(canEditTable ? [selectColumn()] : []),
      ...(isNil(fieldInsert)
        ? fieldColumns
        : [
            ...fieldColumns.slice(0, fieldInsert.position),
            insertFieldColumn(),
            ...fieldColumns.slice(fieldInsert.position),
          ]),
      ...(canEditTable
        ? [addFieldColumn({ tableExternalId, position: fields.length })]
        : []),
    ];
  }, [fields, tableExternalId, fieldInsert, unwrappedFieldIds, canEditTable]);
  const [columnWidths, setColumnWidths] = useState<ColumnSizingState>(() =>
    tableV2ViewState.readColumnWidths({ tableExternalId }),
  );
  const saveColumnWidthsAfterResize = useDebouncedCallback(
    (columnWidths: ColumnSizingState) =>
      tableV2ViewState.saveColumnWidths({ tableExternalId, columnWidths }),
    SAVE_COLUMN_WIDTHS_DELAY_MS,
  );

  function onColumnSizingChange(widthsOrUpdater: Updater<ColumnSizingState>) {
    const nextWidths = functionalUpdate(widthsOrUpdater, columnWidths);
    setColumnWidths(nextWidths);
    saveColumnWidthsAfterResize(nextWidths);
  }

  function onColumnVisibilityChange(
    visibilityOrUpdater: Updater<ColumnVisibilityState>,
  ) {
    const nextVisibility = functionalUpdate(
      visibilityOrUpdater,
      columnVisibility,
    );
    setHiddenFieldIds(
      Object.entries(nextVisibility)
        .filter(([, isVisible]) => !isVisible)
        .map(([fieldId]) => fieldId),
    );
  }

  function onColumnPinningChange(
    pinningOrUpdater: Updater<ColumnPinningState>,
  ) {
    const nextPinning = functionalUpdate(pinningOrUpdater, columnPinning);
    setPinnedFieldIds({
      start: nextPinning.start?.filter(
        (columnId) => columnId !== SELECT_COLUMN_ID,
      ),
      end: nextPinning.end?.filter(
        (columnId) => columnId !== ADD_FIELD_COLUMN_ID,
      ),
    });
  }

  return {
    fieldInsert,
    columns,
    columnVisibility,
    columnPinning,
    columnWidths,
    onColumnSizingChange,
    onColumnVisibilityChange,
    onColumnPinningChange,
  };
}

function toSortKey(columnSort: ColumnSort): TableV2SortKey {
  return {
    fieldExternalId: columnSort.id,
    order: columnSort.desc ? TableV2SortOrder.DESC : TableV2SortOrder.ASC,
  };
}

function findMovedFieldId({
  before,
  after,
}: {
  before: string[];
  after: string[];
}): string | undefined {
  return after.find((id, index) => {
    if (before[index] === id) {
      return false;
    }
    const beforeWithout = before.filter((candidate) => candidate !== id);
    const afterWithout = after.filter((candidate) => candidate !== id);
    return beforeWithout.every(
      (candidate, position) => candidate === afterWithout[position],
    );
  });
}

function toGridRow(record: TableV2Record): GridRow {
  const cached = gridRowByRecord.get(record);
  if (cached) {
    return cached;
  }
  const row = { ...record.fields, [RECORD_ID_KEY]: record.id };
  gridRowByRecord.set(record, row);
  return row;
}

function toRecordFields(row: GridRow): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== RECORD_ID_KEY),
  );
}

function recordIdOf(row: GridRow): string {
  return row[RECORD_ID_KEY];
}

function toColumn({
  field,
  fields,
  tableExternalId,
  wrap,
  canEditTable,
}: {
  field: TableV2FieldResponse;
  fields: TableV2FieldResponse[];
  tableExternalId: string;
  wrap: boolean;
  canEditTable: boolean;
}): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: field.externalId,
    accessorFn: (row) => row[field.externalId],
    header: field.name,
    ...(field.type === FieldType.STATIC_DROPDOWN && {
      cell: ({ getValue }) => {
        const value = getValue();
        const option = field.options.find(
          (candidate) => candidate.value === value,
        );
        return typeof value === 'string' && value !== '' ? (
          <TableV2OptionBadge
            value={value}
            color={option?.color}
            className="align-top"
          />
        ) : null;
      },
    }),
    meta: {
      ...toColumnMeta(field),
      icon: tableV2FieldType.iconOf(field.type),
      iconLabel: tableV2FieldType.labelOf(field.type),
      description: field.description ?? undefined,
      wrap,
      ...(field.type === FieldType.STATIC_DROPDOWN && {
        editor: TableV2OptionPicker,
      }),
      parseValue: (text) => toPastedCellValue({ field, text }),
      renderMenu: ({ onClose }) => (
        <TableV2FieldMenu
          tableExternalId={tableExternalId}
          field={field}
          fields={fields}
          onClose={onClose}
        />
      ),
    },
    minSize: FIELD_MIN_WIDTH,
    enableOrdering: canEditTable,
  };
}

function selectColumn(): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: SELECT_COLUMN_ID,
    header: ({ table }) => (
      <Subscribe source={table.store} selector={(state) => state.rowSelection}>
        {() => (
          <Checkbox
            aria-label={t('Select all')}
            data-testid="table-v2-select-all"
            checked={
              table.getIsAllRowsSelected()
                ? true
                : table.getIsSomeRowsSelected()
                ? 'indeterminate'
                : false
            }
            onCheckedChange={(checked) =>
              table.toggleAllRowsSelected(checked === true)
            }
          />
        )}
      </Subscribe>
    ),
    cell: ({ row }) => (
      <div className="flex h-5 items-center">
        <Checkbox
          aria-label={t('Select record')}
          data-testid="table-v2-select-record"
          checked={row.getIsSelected()}
          onCheckedChange={(checked) => row.toggleSelected(checked === true)}
        />
      </div>
    ),
    size: SELECT_COLUMN_WIDTH,
    minSize: SELECT_COLUMN_WIDTH,
    maxSize: SELECT_COLUMN_WIDTH,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    enableOrdering: false,
    enableCellEditing: false,
    enableCellSelection: false,
  };
}

function insertFieldColumn(): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: INSERT_FIELD_COLUMN_ID,
    header: TableV2InsertFieldHeader,
    cell: () => null,
    size: FIELD_MIN_WIDTH,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    enableOrdering: false,
    enableCellEditing: false,
  };
}

function addFieldColumn({
  tableExternalId,
  position,
}: {
  tableExternalId: string;
  position: number;
}): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: ADD_FIELD_COLUMN_ID,
    header: () => (
      <TableV2AddFieldButton
        tableExternalId={tableExternalId}
        position={position}
      />
    ),
    size: ADD_FIELD_COLUMN_WIDTH,
    meta: { hideCells: true },
    minSize: ADD_FIELD_COLUMN_WIDTH,
    maxSize: ADD_FIELD_COLUMN_WIDTH,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    enableOrdering: false,
    enableCellEditing: false,
    enableCellSelection: false,
  };
}

function toPastedCellValue({
  field,
  text,
}: {
  field: TableV2FieldResponse;
  text: string;
}): unknown {
  const { data, error } = tableV2Values.toFieldValue({
    type: field.type,
    options: field.type === FieldType.STATIC_DROPDOWN ? field.options : [],
    value: text,
    typecast: true,
  });
  if (!isNil(error) || isNil(data)) {
    return null;
  }
  switch (field.type) {
    case FieldType.NUMBER:
      return Number(data);
    case FieldType.STATIC_DROPDOWN:
      return field.options.find((option) => option.id === data)?.value ?? null;
    case FieldType.TEXT:
    case FieldType.DATE:
    case FieldType.DATETIME:
      return data;
  }
}

function toColumnMeta(field: TableV2FieldResponse): DataGridColumnMeta {
  switch (field.type) {
    case FieldType.NUMBER:
      return { label: field.name, variant: 'number' };
    case FieldType.DATE:
      return { label: field.name, variant: 'date' };
    case FieldType.DATETIME:
      return { label: field.name, variant: 'datetime' };
    case FieldType.STATIC_DROPDOWN:
      return {
        label: field.name,
        variant: 'select',
        options: field.options.map((option) => ({
          label: option.value,
          value: option.value,
        })),
      };
    case FieldType.TEXT:
      return { label: field.name, variant: 'long-text' };
  }
}

const RECORD_ID_KEY = '$recordId';
const SELECT_COLUMN_ID = 'select';
const SELECT_COLUMN_WIDTH = 40;
const ADD_FIELD_COLUMN_ID = '$addField';
const ADD_FIELD_COLUMN_WIDTH = 88;
const INSERT_FIELD_COLUMN_ID = '$insertField';
const FIELD_MIN_WIDTH = 160;
const SAVE_COLUMN_WIDTHS_DELAY_MS = 300;
const gridRowByRecord = new WeakMap<TableV2Record, GridRow>();

export const tableV2GridColumns = {
  useColumnLayout,
  toSortKey,
  findMovedFieldId,
  SELECT_COLUMN_ID,
  ADD_FIELD_COLUMN_ID,
  toGridRow,
  toRecordFields,
  recordIdOf,
  toColumn,
  selectColumn,
  insertFieldColumn,
  addFieldColumn,
};

export type GridRow = Record<string, unknown> & { [RECORD_ID_KEY]: string };
