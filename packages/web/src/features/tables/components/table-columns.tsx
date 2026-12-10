import { isNil, Permission } from '@activepieces/core-utils';
import { ApFlagId, FieldType } from '@activepieces/shared';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { ReactNode } from 'react';
import { Column, RenderCellProps } from 'react-data-grid';

import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';

import { ClientRecordData } from '../stores/store/ap-tables-client-state';
import { Row } from '../types/types';

import { ApFieldHeader } from './ap-field-header';
import { useTableState } from './ap-table-state-provider';
import { EditableCell } from './editable-cell';
import { NewFieldPopup } from './new-field-popup';
import { SelectCell, SelectHeaderCell } from './select-column';

export function useTableColumns(createEmptyRecord: () => void) {
  const [fields, setSelectedAgentRunId] = useTableState((state) => [
    state.fields,
    state.setSelectedAgentRunId,
  ]);

  const { data: maxFields } = flagsHooks.useFlag<number>(
    ApFlagId.MAX_FIELDS_PER_TABLE,
  );

  const lockedByOtherUser = useTableState((state) => state.lockedByOtherUser);
  const userHasTableWritePermission = useAuthorization().checkAccess(
    Permission.WRITE_TABLE,
  );
  const canEdit = userHasTableWritePermission && !lockedByOtherUser;
  const isAllowedToCreateField =
    canEdit && maxFields && fields.length < maxFields;

  const newFieldColumn: Column<Row, { id: string }> = {
    key: 'new-field',
    minWidth: 48,
    maxWidth: 48,
    width: 48,
    name: '',
    renderHeaderCell: () => <AddFieldButton />,
    renderCell: () => <div className="empty-cell"></div>,
  };

  const columns: Column<Row, { id: string }>[] = [
    {
      key: 'select-row',
      name: 'Select',
      width: 56,
      minWidth: 56,
      maxWidth: 56,
      resizable: false,
      sortable: false,
      frozen: true,
      renderHeaderCell: () => <SelectHeaderCell />,
      renderCell: (props) => (
        <SelectCell
          row={props.row}
          rowIndex={props.rowIdx + 1}
          onClick={() => {
            if (props.row.locked && props.row.agentRunId) {
              setSelectedAgentRunId(props.row.agentRunId);
            }
          }}
        />
      ),
      renderSummaryCell: () => (
        <AddRecordButton
          handleClick={createEmptyRecord}
          icon={<Plus className="size-4" />}
          ariaLabel={t('Add record')}
        />
      ),
    },
    ...(fields.map((field, index) => ({
      key: field.uuid,
      minWidth: 120,
      width: field.type === FieldType.TEXT ? 240 : 180,
      resizable: true,
      draggable: canEdit,
      name: '',
      renderHeaderCell: () => <ApFieldHeader field={{ ...field, index }} />,
      renderCell: ({
        row,
        column,
        rowIdx,
      }: RenderCellProps<Row, { id: string }>) => (
        <EditableCell
          key={row.id + '_' + field.uuid}
          field={field}
          value={row[field.uuid]}
          row={row}
          column={column}
          rowIdx={rowIdx}
          disabled={!canEdit}
          locked={row.locked}
          onClick={() => {
            if (row.locked && row.agentRunId) {
              setSelectedAgentRunId(row.agentRunId);
            }
          }}
        />
      ),
      renderSummaryCell: () => (
        <AddRecordButton
          handleClick={createEmptyRecord}
          label={index === 0 ? t('Add record') : undefined}
        />
      ),
    })) ?? []),
  ];

  if (isAllowedToCreateField) {
    columns.push(newFieldColumn);
  }
  return columns;
}

export function mapRecordsToRows(
  records: ClientRecordData[],
  fields: any[],
): Row[] {
  if (!records || records.length === 0) return [];
  return records.map((record: ClientRecordData) => {
    const row: Row = {
      id: record.uuid,
      agentRunId: record.agentRunId ?? null,
      locked: !isNil(record.agentRunId),
    };
    record.values.forEach((cell) => {
      const field = fields[cell.fieldIndex];
      if (field) {
        row[field.uuid] = cell.value;
      }
    });
    return row;
  });
}

function AddRecordButton({
  handleClick,
  icon,
  label,
  ariaLabel,
}: AddRecordButtonProps) {
  if (!icon && !label) {
    return (
      <div
        aria-hidden
        className="h-full w-full cursor-pointer border-t border-gray-6 hover:bg-gray-2"
        onClick={handleClick}
      />
    );
  }
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className="flex h-full w-full cursor-pointer items-center justify-start gap-2 border-t border-gray-6 pl-4 text-sm text-gray-11 hover:bg-gray-2 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gray-9"
      onClick={handleClick}
    >
      {icon}
      {label}
    </button>
  );
}

function AddFieldButton() {
  return (
    <NewFieldPopup>
      <button
        type="button"
        aria-label={t('Add field')}
        title={t('Add field')}
        className="flex h-full w-full cursor-pointer items-center justify-center text-gray-11 hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gray-9"
      >
        <Plus className="size-4" />
      </button>
    </NewFieldPopup>
  );
}

type AddRecordButtonProps = {
  handleClick: () => void;
  icon?: ReactNode;
  label?: string;
  ariaLabel?: string;
};
