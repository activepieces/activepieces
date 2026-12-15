import { t } from 'i18next';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React from 'react';

import { Button } from '@/components/ui/button';

interface DataTableBulkActionsProps<TData> {
  selectedRows: TData[];
  actions: Array<{
    render: (
      selectedRows: TData[],
      resetSelection: (keepIds?: string[]) => void,
    ) => React.ReactNode;
  }>;
  resetSelection: (keepIds?: string[]) => void;
  keepVisible?: boolean;
  onClear?: () => void;
  selectionText?: string;
}

export function DataTableBulkActions<TData>({
  selectedRows,
  actions,
  resetSelection,
  keepVisible = false,
  onClear,
  selectionText,
}: DataTableBulkActionsProps<TData>) {
  return (
    <>
      {(selectedRows.length > 0 || keepVisible) && (
        <div aria-hidden className="h-20 shrink-0" />
      )}
      <AnimatePresence>
        {(selectedRows.length > 0 || keepVisible) && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
          >
            <div className="flex items-center bg-panel border rounded-xl shadow-lg py-2 pl-1 pr-1.5">
              <span className="pl-3 pr-1.5 text-sm font-semibold text-gray-12 whitespace-nowrap">
                {selectionText ??
                  t('{count} selected', { count: selectedRows.length })}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  resetSelection();
                  onClear?.();
                }}
              >
                <X className="h-4 w-4" />
              </Button>
              <div className="border-l h-6 mx-2" />
              <div className="flex items-center gap-1.5">
                {actions.map((action, index) => (
                  <React.Fragment key={index}>
                    {action.render(selectedRows, resetSelection)}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
