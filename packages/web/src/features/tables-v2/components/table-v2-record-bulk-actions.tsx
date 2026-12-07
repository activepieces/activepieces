import { t } from 'i18next';
import { CopyIcon, EraserIcon, Trash2Icon } from 'lucide-react';

import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataTableBulkActions } from '@/components/custom/data-table/data-table-bulk-actions';
import { Button } from '@/components/ui/button';

import { GridRow } from './table-v2-grid-columns';

export function TableV2RecordBulkActions({
  table,
  isDuplicating,
  onDuplicate,
  onClear,
}: TableV2RecordBulkActionsProps) {
  return (
    <table.Subscribe selector={(state) => state.rowSelection}>
      {(rowSelection) => {
        const selectedRecordIds = Object.keys(rowSelection).filter(
          (recordId) => rowSelection[recordId],
        );
        return (
          <DataTableBulkActions
            selectedRows={selectedRecordIds}
            resetSelection={() => table.resetRowSelection()}
            actions={[
              {
                render: (recordIds, resetSelection) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={isDuplicating}
                    data-testid="table-v2-duplicate-records"
                    onClick={() => {
                      onDuplicate(recordIds);
                      resetSelection();
                    }}
                  >
                    <CopyIcon />
                    {t('Duplicate')}
                  </Button>
                ),
              },
              {
                render: (recordIds, resetSelection) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="table-v2-clear-records"
                    onClick={() => {
                      onClear(recordIds);
                      resetSelection();
                    }}
                  >
                    <EraserIcon />
                    {t('Clear')}
                  </Button>
                ),
              },
              {
                render: (recordIds) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-11 hover:text-danger-11"
                    data-testid="table-v2-delete-records"
                    onClick={() => table.deleteRows(recordIds)}
                  >
                    <Trash2Icon />
                    {t('Delete')}
                  </Button>
                ),
              },
            ]}
          />
        );
      }}
    </table.Subscribe>
  );
}

type TableV2RecordBulkActionsProps = {
  table: ReturnType<typeof useDataGrid<GridRow>>['table'];
  isDuplicating: boolean;
  onDuplicate: (recordIds: string[]) => void;
  onClear: (recordIds: string[]) => void;
};
