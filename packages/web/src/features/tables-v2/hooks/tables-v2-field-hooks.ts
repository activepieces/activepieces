import { TableV2FieldResponse } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2Api } from '../api/tables-v2-api';
import { FieldMove, tableV2FieldUpdates } from '../lib/table-v2-field-updates';
import { HistoryEntryKind } from '../lib/table-v2-history';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { tablesV2UiHooks } from './tables-v2-ui-hooks';

function useMoveFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesQueue({ tableExternalId }),
    mutationFn: ({ field, position }: FieldMove) =>
      tablesV2Api.updateField({
        tableExternalId,
        fieldExternalId: field.externalId,
        request: { type: field.type, position },
      }),
    onMutate: ({ field, position }) => {
      queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
        fields
          ? tableV2FieldUpdates.reorderFields({ fields, field, position })
          : fields,
      );
    },
    onError: () => {
      internalErrorToast();
      queryClient
        .invalidateQueries({ queryKey: fieldsKey })
        .catch(() => undefined);
    },
  });
}

export const tablesV2FieldHooks = {
  useMoveFieldWithoutHistoryEntry,

  useMoveField: () => {
    const addHistoryEntry = useAddHistoryEntry();
    const { mutate: moveField } = useMoveFieldWithoutHistoryEntry();
    return {
      mutate: (fieldMove: FieldMove) => {
        moveField(fieldMove);
        addHistoryEntry({
          entry: { kind: HistoryEntryKind.FIELD_MOVED, fieldMove },
        });
      },
    };
  },
};

function useAddHistoryEntry() {
  return tablesV2UiHooks.useTableViewStateContext(
    (state) => state.addHistoryEntry,
  );
}
