import { Permission } from '@activepieces/core-utils';
import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { Plus, Table as TableIcon } from 'lucide-react';
import { nanoid } from 'nanoid';
import { useRef, useEffect } from 'react';
import DataGrid, { DataGridHandle } from 'react-data-grid';
import 'react-data-grid/lib/styles.css';
import { useNavigate } from 'react-router-dom';

import { ChatMenuItem } from '@/app/components/chat-panel/chat-menu-item';
import { useTheme } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { useAssistantContext } from '@/features/assistant/assistant-context';
import {
  ApTableHeader,
  NewFieldPopup,
  useTableState,
  useTableLock,
  useTableColumns,
  mapRecordsToRows,
  Row,
  ROW_HEIGHT_MAP,
  RowHeight,
} from '@/features/tables';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import './react-data-grid.css';

const ApTableEditorPage = () => {
  const navigate = useNavigate();
  const projectId = authenticationSession.getProjectId();
  const [
    selectedRecords,
    setSelectedRecords,
    selectedCell,
    setSelectedCell,
    createRecord,
    fields,
    records,
    setLockedByOtherUser,
    reorderField,
    table,
  ] = useTableState((state) => [
    state.selectedRecords,
    state.setSelectedRecords,
    state.selectedCell,
    state.setSelectedCell,
    state.createRecord,
    state.fields,
    state.records,
    state.setLockedByOtherUser,
    state.reorderField,
    state.table,
  ]);

  // the lock lives in the table state provider, above the take-over refresh
  // remount boundary, so refreshing never releases the just-acquired lock
  useAssistantContext(
    table
      ? {
          kind: 'table',
          id: table.id,
          label: table.name,
          selection: { ids: [...selectedRecords], noun: 'rows' },
        }
      : null,
  );
  const { lockedBy, acquiring, takeOver } = useTableLock();
  const blockedByLock = !!lockedBy || acquiring;

  useEffect(() => {
    setLockedByOtherUser(blockedByLock);
  }, [blockedByLock, setLockedByOtherUser]);

  const gridRef = useRef<DataGridHandle>(null);
  const { resolvedTheme } = useTheme();
  const { data: maxRecords } = flagsHooks.useFlag<number>(
    ApFlagId.MAX_RECORDS_PER_TABLE,
  );
  const userHasTableWritePermission = useAuthorization().checkAccess(
    Permission.WRITE_TABLE,
  );
  const canEdit = userHasTableWritePermission && !blockedByLock;
  const isAllowedToCreateRecord =
    canEdit && maxRecords && records.length < maxRecords;

  const createEmptyRecord = () => {
    createRecord({
      uuid: nanoid(),
      agentRunId: null,
      values: [],
    });
    requestAnimationFrame(() => {
      gridRef.current?.scrollToCell({
        rowIdx: records.length,
        idx: 0,
      });
      setSelectedCell({
        rowIdx: records.length,
        columnIdx: 1,
      });
    });
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        selectedCell &&
        !(event.target as HTMLElement).closest(
          `#editable-cell-${selectedCell.rowIdx}-${selectedCell.columnIdx}`,
        )
      ) {
        setSelectedCell(null);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [selectedCell]);

  const columns = useTableColumns(createEmptyRecord);
  const rows = mapRecordsToRows(records, fields);

  const handleColumnsReorder = (sourceKey: string, targetKey: string) => {
    const sourceIndex = fields.findIndex((field) => field.uuid === sourceKey);
    const targetIndex = fields.findIndex((field) => field.uuid === targetKey);
    if (sourceIndex === -1 || targetIndex === -1) {
      return;
    }
    reorderField(sourceIndex, targetIndex);
  };

  const handleBack = () => {
    navigate(`/projects/${projectId}/tables`);
  };

  const hasFields = fields.length > 0;

  return (
    <div className="flex h-full w-full flex-col items-start justify-start">
      <ApTableHeader
        onBack={handleBack}
        lockedBy={lockedBy}
        takeOver={takeOver}
        chatMenuItem={<ChatMenuItem />}
      />
      <div className="flex min-h-0 w-full flex-1 flex-col pb-(--notch-clearance-bottom,0px)">
        {hasFields ? (
          <DataGrid
            ref={gridRef}
            columns={columns}
            rows={rows}
            rowKeyGetter={(row: Row) => row.id}
            selectedRows={selectedRecords}
            onSelectedRowsChange={setSelectedRecords}
            onColumnsReorder={handleColumnsReorder}
            aria-label={table.name}
            className={cn(
              'ap-table-grid w-full !h-full !border-0',
              resolvedTheme === 'dark' ? 'rdg-dark' : 'rdg-light',
            )}
            bottomSummaryRows={
              isAllowedToCreateRecord ? [{ id: 'new-record' }] : []
            }
            rowHeight={ROW_HEIGHT_MAP[RowHeight.DEFAULT]}
            headerRowHeight={ROW_HEIGHT_MAP[RowHeight.COMPACT]}
            summaryRowHeight={ROW_HEIGHT_MAP[RowHeight.DEFAULT]}
          />
        ) : (
          <TableEmptyState canEdit={canEdit} />
        )}
        {hasFields && records.length === 0 && (
          <p className="px-4 py-3 text-sm text-gray-11">
            {canEdit
              ? t('No records yet. Add one below, or import a CSV file.')
              : t('No records yet.')}
          </p>
        )}
      </div>
    </div>
  );
};

function TableEmptyState({ canEdit }: { canEdit: boolean }) {
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia>
          <TableIcon className="size-5 text-gray-11" />
        </EmptyMedia>
        <EmptyTitle>{t('This table has no fields yet')}</EmptyTitle>
        <EmptyDescription>
          {canEdit
            ? t(
                'Fields are the columns of your table: text, numbers, dates or a list of options. Add one to start.',
              )
            : t(
                'Fields are the columns of your table. Someone with edit access can add them.',
              )}
        </EmptyDescription>
      </EmptyHeader>
      {canEdit && (
        <EmptyContent>
          <NewFieldPopup>
            <Button>
              <Plus className="size-4" />
              {t('Add field')}
            </Button>
          </NewFieldPopup>
        </EmptyContent>
      )}
    </Empty>
  );
}

ApTableEditorPage.displayName = 'ApTableEditorPage';

export { ApTableEditorPage };
