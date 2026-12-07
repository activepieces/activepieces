import { TableV2FieldResponse } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2Api } from '../api/tables-v2-api';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

export const tablesV2FieldHooks = {
  useMoveField: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: ({ field, position }: FieldMove) =>
        tablesV2Api.updateField({
          tableExternalId,
          fieldExternalId: field.externalId,
          request: { type: field.type, position },
        }),
      onMutate: ({ field, position }) => {
        queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
          fields ? reorderFields({ fields, field, position }) : fields,
        );
      },
      onError: () => {
        internalErrorToast();
        queryClient
          .invalidateQueries({ queryKey: fieldsKey })
          .catch(() => undefined);
      },
    });
  },
};

function reorderFields({
  fields,
  field,
  position,
}: FieldMove & { fields: TableV2FieldResponse[] }): TableV2FieldResponse[] {
  const others = fields.filter((candidate) => candidate.id !== field.id);
  return [...others.slice(0, position), field, ...others.slice(position)].map(
    (candidate, index) => ({ ...candidate, position: index }),
  );
}

type TableRef = {
  tableExternalId: string;
};

type FieldMove = {
  field: TableV2FieldResponse;
  position: number;
};
