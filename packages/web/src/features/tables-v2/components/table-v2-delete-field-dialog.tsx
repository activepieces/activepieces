import { isNil } from '@activepieces/shared';
import { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';

export function TableV2DeleteFieldDialog() {
  const [fieldToDelete, setFieldToDelete] =
    tablesV2UiHooks.useTableViewStateContext((state) => [
      state.fieldToDelete,
      state.setFieldToDelete,
    ]);
  const { mutateAsync: deleteField } = tablesV2FieldHooks.useDeleteField();
  const { data: table } = tablesV2Hooks.useTable({
    tableExternalId: tablesV2UiHooks.useTableExternalId(),
  });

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
        'Delete this field from {table}? It will be removed from all views.',
        { table: table?.name ?? '' },
      )}
      entityName={fieldToDelete?.name ?? ''}
      buttonText={t('Delete')}
      mutationFn={async () => {
        if (!isNil(fieldToDelete)) {
          await deleteField(fieldToDelete);
        }
      }}
      onError={() => internalErrorToast()}
    />
  );
}
