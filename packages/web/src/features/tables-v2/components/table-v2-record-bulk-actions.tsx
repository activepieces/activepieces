import { t } from 'i18next';
import { Trash2Icon } from 'lucide-react';

import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataTableBulkActions } from '@/components/custom/data-table/data-table-bulk-actions';
import { Button } from '@/components/ui/button';

import { GridRow } from '../lib/table-v2-grid-rows';

export function TableV2RecordBulkActions({
  table,
}: TableV2RecordBulkActionsProps) {
  return (
    <table.Subscribe selector={(state) => state.rowSelection}>
      {(rowSelection) => {
        const selectedRecordIds = Object.keys(rowSelection).filter(
          (recordId) => rowSelection[recordId],
        );
        return (
          <div data-grid-popover="" className="contents">
            <DataTableBulkActions
              selectedRows={selectedRecordIds}
              resetSelection={() => table.resetRowSelection()}
              actions={[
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
          </div>
        );
      }}
    </table.Subscribe>
  );
}

type TableV2RecordBulkActionsProps = {
  table: ReturnType<typeof useDataGrid<GridRow>>['table'];
};
