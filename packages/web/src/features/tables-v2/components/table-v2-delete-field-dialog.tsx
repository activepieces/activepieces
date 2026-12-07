import { isNil } from '@activepieces/shared';
import { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';

export function TableV2DeleteFieldDialog({
  tableExternalId,
}: TableV2DeleteFieldDialogProps) {
  const { fieldToDelete, setFieldToDelete } = tablesV2UiHooks.useUiStore();
  const deleteField = tablesV2FieldHooks.useDeleteField({ tableExternalId });
  const { data: table } = tablesV2Hooks.useTable({ tableExternalId });

  return (
    <ConfirmationDeleteDialog
      open={!isNil(fieldToDelete)}
      onOpenChange={(open) => {
        if (!open) {
          setFieldToDelete(null);
        }
      }}
      title={t('Delete field')}
      message={t(
        'Delete this field from {table}? It will be removed from all views, and its data cannot be restored.',
        { table: table?.name ?? '' },
      )}
      entityName={fieldToDelete?.name ?? ''}
      buttonText={t('Delete')}
      mutationFn={async () => {
        if (!isNil(fieldToDelete)) {
          await deleteField.mutateAsync(fieldToDelete);
        }
      }}
      onError={() => internalErrorToast()}
    />
  );
}

type TableV2DeleteFieldDialogProps = {
  tableExternalId: string;
};
