import { TableV2FieldResponse } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { tablesV2Api } from '../api/tables-v2-api';
import { FieldMove, tableV2FieldUpdates } from '../lib/table-v2-field-updates';
import { HistoryEntry, HistoryEntryKind } from '../lib/table-v2-history';
import { tableV2PendingChanges } from '../lib/table-v2-pending-changes';
import { tableV2SaveErrors } from '../lib/table-v2-save-errors';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { tablesV2UiHooks } from './tables-v2-ui-hooks';

function useMoveFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
  const mutationKey = tablesV2QueryKeys.moveField({ tableExternalId });
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
    mutationKey,
    mutationFn: ({ field, position }: FieldMove) =>
      tablesV2Api.updateField({
        tableExternalId,
        fieldExternalId: field.externalId,
        request: { type: field.type, position },
      }),
    onMutate: async ({ field, position }) => {
      await queryClient.cancelQueries({ queryKey: fieldsKey });
      queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
        fields
          ? tableV2FieldUpdates.reorderFields({ fields, field, position })
          : fields,
      );
    },
    onError: (error) => tableV2SaveErrors.showToast(error),
    onSettled: () => {
      const isLastPendingMove = queryClient.isMutating({ mutationKey }) === 1;
      if (!isLastPendingMove) {
        return;
      }
      tableV2PendingChanges
        .waitUntilSettled({ queryClient, tableExternalId })
        .then(() => queryClient.invalidateQueries({ queryKey: fieldsKey }))
        .catch(() => undefined);
    },
  });
}

export const tablesV2FieldHooks = {
  useMoveFieldWithoutHistoryEntry,

  useMoveField: () => {
    const addHistoryEntry = useAddHistoryEntry();
    const removeHistoryEntry = useRemoveHistoryEntry();
    const { mutateAsync: moveField } = useMoveFieldWithoutHistoryEntry();
    return {
      mutate: (fieldMove: FieldMove) => {
        const entry: HistoryEntry = {
          kind: HistoryEntryKind.FIELD_MOVED,
          fieldMove,
        };
        moveField(fieldMove).catch(() => removeHistoryEntry({ entry }));
        addHistoryEntry({ entry });
      },
    };
  },
};

function useAddHistoryEntry() {
  return tablesV2UiHooks.useTableViewStateContext(
    (state) => state.addHistoryEntry,
  );
}

function useRemoveHistoryEntry() {
  return tablesV2UiHooks.useTableViewStateContext(
    (state) => state.removeHistoryEntry,
  );
}
