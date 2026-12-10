import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2SortKey,
  TableV2SortOrder,
} from '@activepieces/shared';
import {
  ColumnDef,
  ColumnPinningState,
  ColumnSizingState,
  ColumnSort,
  ColumnVisibilityState,
  functionalUpdate,
  SortingState,
  Subscribe,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { useMemo, useRef, useState } from 'react';

import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { Checkbox } from '@/components/ui/checkbox';

import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import { GridRow, tableV2GridRows } from '../lib/table-v2-grid-rows';

import { TableV2FieldMenu } from './table-v2-field-menu';
import {
  TableV2AddFieldButton,
  TableV2InsertFieldHeader,
} from './table-v2-new-field-form';
import { TableV2OptionBadge } from './table-v2-option-badge';
import { TableV2OptionPicker } from './table-v2-option-picker';

function useColumnLayout({
  canEditTable,
  getIsColumnResizing,
}: {
  canEditTable: boolean;
  getIsColumnResizing: () => boolean;
}) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const [
    fieldInsert,
    pinnedFieldIds,
    unwrappedFieldIds,
    fieldWidths,
    changeViewSettings,
  ] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.fieldInsert,
    state.viewSettings.pinnedFieldIds,
    state.viewSettings.unwrappedFieldIds,
    state.viewSettings.fieldWidths,
    state.changeViewSettings,
  ]);
  const { sort } = tablesV2UiHooks.useSort();
  const sorting: SortingState = useMemo(() => sort.map(toGridSort), [sort]);
  const { hiddenFieldIds, setHiddenFieldIds } =
    tablesV2UiHooks.useHiddenFieldIds();
  const columnVisibility: ColumnVisibilityState = useMemo(
    () => Object.fromEntries(hiddenFieldIds.map((fieldId) => [fieldId, false])),
    [hiddenFieldIds],
  );
  const columnPinning: ColumnPinningState = useMemo(() => {
    const knownFieldIds = new Set(fields.map((field) => field.externalId));
    const endPinnedFieldIds = pinnedFieldIds.end.filter((fieldId) =>
      knownFieldIds.has(fieldId),
    );
    return {
      start: [
        SELECT_COLUMN_ID,
        ...pinnedFieldIds.start.filter((fieldId) => knownFieldIds.has(fieldId)),
      ],
      end:
        endPinnedFieldIds.length > 0
          ? [...endPinnedFieldIds, ADD_FIELD_COLUMN_ID]
          : [],
    };
  }, [fields, pinnedFieldIds]);
  const columns = useMemo(() => {
    const fieldColumns = fields.map((field) =>
      toColumn({
        field,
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
      ...(canEditTable ? [addFieldColumn({ position: fields.length })] : []),
    ];
  }, [fields, fieldInsert, unwrappedFieldIds, canEditTable]);
  const [draggedColumnWidths, setDraggedColumnWidths] =
    useState<ColumnSizingState | null>(null);
  const draggedColumnWidthsRef = useRef<ColumnSizingState | null>(null);
  const dragEndListenersRef = useRef<AbortController | null>(null);

  function onColumnSizingChange(widthsOrUpdater: Updater<ColumnSizingState>) {
    const nextWidths = functionalUpdate(
      widthsOrUpdater,
      draggedColumnWidthsRef.current ?? fieldWidths,
    );
    if (!getIsColumnResizing()) {
      changeViewSettings({ fieldWidths: nextWidths });
      return;
    }
    if (dragEndListenersRef.current === null) {
      dragEndListenersRef.current = listenForDragEnd(saveDraggedColumnWidths);
    }
    draggedColumnWidthsRef.current = nextWidths;
    setDraggedColumnWidths(nextWidths);
  }

  function saveDraggedColumnWidths() {
    dragEndListenersRef.current?.abort();
    dragEndListenersRef.current = null;
    const widths = draggedColumnWidthsRef.current;
    draggedColumnWidthsRef.current = null;
    setDraggedColumnWidths(null);
    if (widths !== null) {
      changeViewSettings({ fieldWidths: widths });
    }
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
    changeViewSettings({
      pinnedFieldIds: {
        start: (nextPinning.start ?? []).filter(
          (columnId) => columnId !== SELECT_COLUMN_ID,
        ),
        end: (nextPinning.end ?? []).filter(
          (columnId) => columnId !== ADD_FIELD_COLUMN_ID,
        ),
      },
    });
  }

  return {
    fieldInsert,
    columns,
    sorting,
    columnVisibility,
    columnPinning,
    columnWidths: draggedColumnWidths ?? fieldWidths,
    onColumnSizingChange,
    onColumnVisibilityChange,
    onColumnPinningChange,
  };
}

function toGridSort(sortKey: TableV2SortKey): ColumnSort {
  return {
    id: sortKey.fieldExternalId,
    desc: sortKey.order === TableV2SortOrder.DESC,
  };
}

function listenForDragEnd(onDragEnd: () => void): AbortController {
  const listeners = new AbortController();
  for (const eventName of DRAG_END_EVENTS) {
    window.addEventListener(eventName, onDragEnd, { signal: listeners.signal });
  }
  return listeners;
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

function toColumn({
  field,
  wrap,
  canEditTable,
}: {
  field: TableV2FieldResponse;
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
        return option ? (
          <TableV2OptionBadge
            value={option.value}
            color={option.color}
            className="align-top"
          />
        ) : null;
      },
    }),
    meta: {
      ...toColumnMeta(field),
      icon: tableV2FieldType.findFieldTypeIcon(field.type),
      iconLabel: tableV2FieldType.findFieldTypeLabel(field.type),
      description: field.description ?? undefined,
      wrap,
      ...(field.type === FieldType.STATIC_DROPDOWN && {
        editor: TableV2OptionPicker,
      }),
      parseValue: (text) =>
        tableV2GridRows.parseCellValueForGrid({ field, value: text }),
      renderMenu: ({ onClose }) => (
        <TableV2FieldMenu field={field} onClose={onClose} />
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
          onCheckedChange={(checked) =>
            row.getToggleSelectedHandler()({
              target: { checked: checked === true },
              shiftKey: false,
            })
          }
          onClick={(event) => {
            if (!event.shiftKey) {
              return;
            }
            event.preventDefault();
            row.getToggleSelectedHandler()({
              target: { checked: !row.getIsSelected() },
              shiftKey: true,
            });
          }}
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
    header: () => <TableV2InsertFieldHeader />,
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
  position,
}: {
  position: number;
}): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: ADD_FIELD_COLUMN_ID,
    header: () => <TableV2AddFieldButton position={position} />,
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

const SELECT_COLUMN_ID = 'select';
const SELECT_COLUMN_WIDTH = 40;
const ADD_FIELD_COLUMN_ID = '$addField';
const ADD_FIELD_COLUMN_WIDTH = 88;
const INSERT_FIELD_COLUMN_ID = '$insertField';
const FIELD_MIN_WIDTH = 160;
const DRAG_END_EVENTS = ['mouseup', 'touchend', 'touchcancel'] as const;

export const tableV2GridColumns = {
  useColumnLayout,
  findMovedFieldId,
  SELECT_COLUMN_ID,
  ADD_FIELD_COLUMN_ID,
  toColumn,
  selectColumn,
  insertFieldColumn,
  addFieldColumn,
};
