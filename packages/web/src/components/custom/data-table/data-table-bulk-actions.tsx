import { t } from 'i18next';
import { X } from 'lucide-react';
import React from 'react';

import { Button } from '@/components/ui/button';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

interface DataTableBulkActionsProps<TData> {
  selectedRows: TData[];
  actions: Array<{
    render: (
      selectedRows: TData[],
      resetSelection: (keepIds?: string[]) => void,
    ) => React.ReactNode;
  }>;
  resetSelection: (keepIds?: string[]) => void;
  className?: string;
}

export function DataTableBulkActions<TData>({
  selectedRows,
  actions,
  resetSelection,
  className,
}: DataTableBulkActionsProps<TData>) {
  return (
    <div
      role="toolbar"
      aria-label={t('Bulk actions')}
      data-testid="data-table-bulk-bar"
      className={cn(
        'flex min-h-14 flex-wrap items-center gap-2 py-3',
        className ?? DASHBOARD_CONTENT_PADDING_X,
      )}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('Clear selection')}
        onClick={() => resetSelection()}
      >
        <X />
      </Button>
      <span className="pr-2 text-sm font-medium text-gray-12 tabular-nums">
        {t('{count} selected', { count: selectedRows.length })}
      </span>
      {actions.map((action, index) => (
        <React.Fragment key={index}>
          {action.render(selectedRows, resetSelection)}
        </React.Fragment>
      ))}
    </div>
  );
}
