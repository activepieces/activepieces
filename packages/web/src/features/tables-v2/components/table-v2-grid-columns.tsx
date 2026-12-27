import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2SortKey,
  TableV2SortOrder,
} from '@activepieces/shared';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import {
  CellContext,
  ColumnDef,
  ColumnPinningState,
  ColumnSizingState,
  ColumnSort,
  ColumnVisibilityState,
  functionalUpdate,
  SortingState,
  Subscribe,
  Row,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { Maximize2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import { GridRow, tableV2GridRows } from '../lib/table-v2-grid-rows';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { TableV2FieldMenu } from './table-v2-field-menu';
import {
  TableV2AddFieldButton,
  TableV2InsertFieldHeader,
} from './table-v2-new-field-form';
import { TableV2OptionBadge } from './table-v2-option-badge';
import { TableV2OptionPicker } from './table-v2-option-picker';

function useColumnLayout({
  canEditTable,
  onExpandRecord,
  getIsColumnResizing,
}: {
  canEditTable: boolean;
  onExpandRecord: (recordId: string) => void;
  getIsColumnResizing: () => boolean;
}) {
  const queryClient = useQueryClient();
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const gridFields = useGridFields();
  const [
    fieldInsert,
    pinnedFieldExternalIds,
    unwrappedFieldExternalIds,
    fieldWidths,
    changeViewSettings,
  ] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.fieldInsert,
    state.viewSettings.pinnedFieldExternalIds,
    state.viewSettings.unwrappedFieldExternalIds,
    state.viewSettings.fieldWidths,
    state.changeViewSettings,
  ]);
  const { sort } = tablesV2UiHooks.useSort();
  const sorting: SortingState = useMemo(() => sort.map(toGridSort), [sort]);
  const { hiddenFieldExternalIds, setHiddenFieldExternalIds } =
    tablesV2UiHooks.useHiddenFieldExternalIds();
  const columnVisibility: ColumnVisibilityState = useMemo(
    () =>
      Object.fromEntries(
        hiddenFieldExternalIds.map((fieldId) => [fieldId, false]),
      ),
    [hiddenFieldExternalIds],
  );
  const columnPinning: ColumnPinningState = useMemo(() => {
    const knownFieldIds = new Set(gridFields.map((field) => field.externalId));
    const endPinnedFieldExternalIds = pinnedFieldExternalIds.end.filter(
      (fieldId) => knownFieldIds.has(fieldId),
    );
    return {
      start: [
        SELECT_COLUMN_ID,
        ...pinnedFieldExternalIds.start.filter((fieldId) =>
          knownFieldIds.has(fieldId),
        ),
      ],
      end:
        endPinnedFieldExternalIds.length > 0
          ? [...endPinnedFieldExternalIds, ADD_FIELD_COLUMN_ID]
          : [],
    };
  }, [gridFields, pinnedFieldExternalIds]);
  const columns = useMemo(() => {
    const fieldColumns = gridFields.map((field) =>
      toGridColumn({
        field,
        wrap: !unwrappedFieldExternalIds.includes(field.externalId),
        canEditTable,
        queryClient,
        tableExternalId,
      }),
    );
    return [
      ...(canEditTable ? [selectColumn({ onExpandRecord })] : []),
      ...(isNil(fieldInsert)
        ? fieldColumns
        : [
            ...fieldColumns.slice(0, fieldInsert.position),
            insertFieldColumn(),
            ...fieldColumns.slice(fieldInsert.position),
          ]),
      ...(canEditTable
        ? [addFieldColumn({ position: gridFields.length })]
        : []),
    ];
  }, [
    gridFields,
    fieldInsert,
    unwrappedFieldExternalIds,
    canEditTable,
    queryClient,
    tableExternalId,
    onExpandRecord,
  ]);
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
    setHiddenFieldExternalIds(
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
      pinnedFieldExternalIds: {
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

function useGridFields(): GridField[] {
  const { data: gridFields = NO_GRID_FIELDS } = tablesV2Hooks.useFields({
    tableExternalId: tablesV2UiHooks.useTableExternalId(),
    refetchOnMount: false,
    select: (fields) => fields.map(toGridField),
  });
  return gridFields;
}

function toGridField({
  externalId,
  type,
  name,
  description,
}: TableV2FieldResponse): GridField {
  return { externalId, type, name, description };
}

function toGridColumn({
  field,
  wrap,
  canEditTable,
  queryClient,
  tableExternalId,
}: {
  field: GridField;
  wrap: boolean;
  canEditTable: boolean;
  queryClient: QueryClient;
  tableExternalId: string;
}): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: field.externalId,
    accessorFn: (row) => row[field.externalId],
    header: field.name,
    ...(field.type === FieldType.STATIC_DROPDOWN && {
      cell: TableV2OptionCell,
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
        parsePastedText({
          queryClient,
          tableExternalId,
          fieldExternalId: field.externalId,
          text,
        }),
      renderMenu: ({ onClose }) => (
        <LoadedFieldMenu fieldExternalId={field.externalId} onClose={onClose} />
      ),
    },
    minSize: FIELD_MIN_WIDTH,
    enableOrdering: canEditTable,
  };
}

function parsePastedText({
  queryClient,
  tableExternalId,
  fieldExternalId,
  text,
}: {
  queryClient: QueryClient;
  tableExternalId: string;
  fieldExternalId: string;
  text: string;
}): unknown {
  const field = queryClient
    .getQueryData<TableV2FieldResponse[]>(
      tablesV2QueryKeys.fields({ tableExternalId }),
    )
    ?.find((candidate) => candidate.externalId === fieldExternalId);
  return field
    ? tableV2GridRows.parseCellValueForGrid({ field, value: text })
    : null;
}

function TableV2OptionCell({
  column,
  getValue,
}: CellContext<DataGridFeatures, GridRow, unknown>) {
  const field = tablesV2UiHooks.useLoadedField(column.id);
  const value = getValue();
  const option =
    field?.type === FieldType.STATIC_DROPDOWN
      ? field.options.find((candidate) => candidate.value === value)
      : undefined;
  return option ? (
    <TableV2OptionBadge
      value={option.value}
      color={option.color}
      className="align-top"
    />
  ) : null;
}

function LoadedFieldMenu({
  fieldExternalId,
  onClose,
}: {
  fieldExternalId: string;
  onClose: () => void;
}) {
  const field = tablesV2UiHooks.useLoadedField(fieldExternalId);
  return field ? <TableV2FieldMenu field={field} onClose={onClose} /> : null;
}

function selectColumn({
  onExpandRecord,
}: {
  onExpandRecord: (recordId: string) => void;
}): ColumnDef<DataGridFeatures, GridRow> {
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
      <div className="relative flex h-5 items-center">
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
        <ExpandRecordButton row={row} onExpandRecord={onExpandRecord} />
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

function ExpandRecordButton({
  row,
  onExpandRecord,
}: {
  row: Row<DataGridFeatures, GridRow>;
  onExpandRecord: (recordId: string) => void;
}) {
  const gridFields = useGridFields();
  const { hiddenFieldExternalIds } =
    tablesV2UiHooks.useHiddenFieldExternalIds();
  const recordTitle = tableV2GridRows.findRecordTitle({
    fields: gridFields,
    hiddenFieldExternalIds,
    values: row.original,
  });
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={
            isNil(recordTitle)
              ? t('Expand record {recordNumber}', {
                  recordNumber: row.index + 1,
                })
              : t('Expand {recordTitle}', { recordTitle })
          }
          data-testid="table-v2-expand-record"
          className="absolute inset-s-5 top-1/2 size-6.5 -translate-y-1/2 text-gray-11 opacity-0 group-hover/row:opacity-100 group-data-highlighted/row:opacity-100 focus-visible:opacity-100"
          onClick={() => onExpandRecord(row.id)}
        >
          <Maximize2 />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t('Expand record')}</TooltipContent>
    </Tooltip>
  );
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

function toColumnMeta(field: GridField): DataGridColumnMeta {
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
        options: [],
      };
    case FieldType.TEXT:
      return { label: field.name, variant: 'long-text' };
  }
}

const SELECT_COLUMN_ID = 'select';
const SELECT_COLUMN_WIDTH = 70;
const ADD_FIELD_COLUMN_ID = '$addField';
const ADD_FIELD_COLUMN_WIDTH = 88;
const INSERT_FIELD_COLUMN_ID = '$insertField';
const FIELD_MIN_WIDTH = 160;
const NO_GRID_FIELDS: GridField[] = [];
const DRAG_END_EVENTS = ['mouseup', 'touchend', 'touchcancel'] as const;

export const tableV2GridColumns = {
  useColumnLayout,
  findMovedFieldId,
  SELECT_COLUMN_ID,
  ADD_FIELD_COLUMN_ID,
  toGridColumn,
  selectColumn,
  insertFieldColumn,
  addFieldColumn,
};

type GridField = Pick<
  TableV2FieldResponse,
  'externalId' | 'type' | 'name' | 'description'
>;
