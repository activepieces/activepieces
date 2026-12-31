import { t } from 'i18next';
import { Download, FolderInput, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LoadingSpinner } from '@/components/custom/spinner';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

type AutomationsSelectionBarProps = {
  selectedCount: number;
  isDeleting: boolean;
  isMoving: boolean;
  isExporting: boolean;
  hasMovableItems: boolean;
  hasExportableItems: boolean;
  canEdit?: boolean;
  onMoveClick: () => void;
  onDeleteClick: () => void;
  onExportClick: () => void;
  onClearSelection: () => void;
};

export const AutomationsSelectionBar = ({
  selectedCount,
  isDeleting,
  isMoving,
  isExporting,
  hasMovableItems,
  hasExportableItems,
  canEdit = true,
  onMoveClick,
  onDeleteClick,
  onExportClick,
  onClearSelection,
}: AutomationsSelectionBarProps) => {
  const { embedState } = useEmbedding();

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
        >
          <div
            className="flex items-center bg-gray-1 border rounded-xl shadow-lg py-2 pl-1 pr-1.5"
            data-testid="automations-selection-bar"
          >
            <span className="pl-3 pr-1.5 text-sm font-semibold text-gray-12">
              {t('{count} selected', { count: selectedCount })}
            </span>
            <Button variant="ghost" size="icon-sm" onClick={onClearSelection}>
              <X className="h-4 w-4" />
            </Button>
            <div className="border-l h-6 mx-2" />
            <div className="flex items-center gap-1.5">
              {canEdit && !embedState.hideFolders && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onMoveClick}
                  disabled={isMoving || !hasMovableItems}
                >
                  <FolderInput className="h-4 w-4 mr-1" />
                  {t('Move to')}
                </Button>
              )}
              {!embedState.hideExportAndImportFlow && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onExportClick}
                  disabled={isExporting || !hasExportableItems}
                >
                  {isExporting ? (
                    <LoadingSpinner className="size-4 mr-2" />
                  ) : (
                    <Download className="size-4 mr-2" />
                  )}
                  {isExporting ? t('Exporting') : t('Export')}
                </Button>
              )}
              {canEdit && (
                <ConfirmationDeleteDialog
                  title={t('Delete Selected Items')}
                  message={t(
                    'This will permanently delete {count} selected items. This action cannot be undone.',
                    { count: selectedCount },
                  )}
                  mutationFn={async () => onDeleteClick()}
                  onError={(error) =>
                    toast.error(
                      api.extractServerErrorMessage(
                        error,
                        t('Failed to delete items'),
                      ),
                    )
                  }
                  entityName={t('items')}
                  buttonText={t('Delete')}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-11 hover:text-danger-11"
                    disabled={isDeleting}
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    {t('Delete')}
                  </Button>
                </ConfirmationDeleteDialog>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
