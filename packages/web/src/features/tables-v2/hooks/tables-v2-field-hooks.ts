import {
  ColorName,
  CreateTableV2FieldRequest,
  FieldType,
  isNil,
  TableV2DropdownOption,
  TableV2FieldResponse,
  UpdateTableV2FieldRequest,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2Api } from '../api/tables-v2-api';
import { tableV2OptionColor } from '../lib/table-v2-option-color';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

export const tablesV2FieldHooks = {
  useCreateField: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: async ({ request, position }: FieldCreate) => {
        const created = await tablesV2Api.createField({
          tableExternalId,
          request,
        });
        if (position === created.position) {
          return created;
        }
        return tablesV2Api.updateField({
          tableExternalId,
          fieldExternalId: created.externalId,
          request: { type: created.type, position },
        });
      },
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
        }),
      onError: () => internalErrorToast(),
    });
  },

  useUpdateField: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: ({ field, request }: FieldUpdate) =>
        tablesV2Api.updateField({
          tableExternalId,
          fieldExternalId: field.externalId,
          request,
        }),
      onMutate: ({ field, request }) => {
        queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
          fields?.map((candidate) =>
            candidate.id === field.id
              ? withSavedOptions({ field: candidate, request })
              : candidate,
          ),
        );
      },
      onSuccess: (updated, { field, request }) => {
        queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
          fields?.map((candidate) =>
            candidate.id === updated.id ? updated : candidate,
          ),
        );
        if (changesStoredValues({ field, request })) {
          queryClient
            .invalidateQueries({
              queryKey: tablesV2QueryKeys.records({ tableExternalId }),
            })
            .catch(() => undefined);
        } else if (changesOptionOrder({ field, request })) {
          queryClient
            .invalidateQueries({
              queryKey: tablesV2QueryKeys.records({ tableExternalId }),
              predicate: (query) =>
                isSortedBy({
                  queryKey: query.queryKey,
                  fieldExternalId: field.externalId,
                }),
            })
            .catch(() => undefined);
        }
      },
      onError: () => {
        internalErrorToast();
        queryClient
          .invalidateQueries({ queryKey: fieldsKey })
          .catch(() => undefined);
      },
    });
  },

  useOptionEdits: ({ tableExternalId, fieldExternalId }: OptionEditsRef) => {
    const queryClient = useQueryClient();
    const updateField = tablesV2FieldHooks.useUpdateField({ tableExternalId });

    function saveOptions(
      buildOptions: (options: TableV2DropdownOption[]) => OptionDraft[],
    ): boolean {
      const field = queryClient
        .getQueryData<TableV2FieldResponse[]>(
          tablesV2QueryKeys.fields({ tableExternalId }),
        )
        ?.find((candidate) => candidate.externalId === fieldExternalId);
      if (isNil(field) || field.type !== FieldType.STATIC_DROPDOWN) {
        return false;
      }
      updateField.mutate({
        field,
        request: {
          type: FieldType.STATIC_DROPDOWN,
          options: buildOptions(field.options).map(withoutPendingId),
        },
      });
      return true;
    }

    return {
      add: (value: string) =>
        saveOptions((options) => [
          ...options,
          { value, color: tableV2OptionColor.nextFor(options) },
        ]),
      update: (option: TableV2DropdownOption) =>
        saveOptions((options) =>
          options.map((other) => (other.id === option.id ? option : other)),
        ),
      remove: (optionId: string) =>
        saveOptions((options) =>
          options.filter((option) => option.id !== optionId),
        ),
      reorder: (orderedOptions: TableV2DropdownOption[]) =>
        saveOptions(() => orderedOptions),
    };
  },

  useDeleteField: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    return useMutation({
      scope: {
        id: tablesV2QueryKeys.pendingChangesQueueId({ tableExternalId }),
      },
      mutationFn: (field: TableV2FieldResponse) =>
        tablesV2Api.deleteField({
          tableExternalId,
          fieldExternalId: field.externalId,
        }),
      onSuccess: (_result, deleted) => {
        queryClient.setQueryData<TableV2FieldResponse[]>(
          tablesV2QueryKeys.fields({ tableExternalId }),
          (fields) => fields?.filter((field) => field.id !== deleted.id),
        );
      },
      onError: () => internalErrorToast(),
    });
  },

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

function withoutPendingId(option: OptionDraft): OptionDraft {
  return option.id?.startsWith(PENDING_OPTION_ID_PREFIX)
    ? { value: option.value, color: option.color }
    : option;
}

function changesOptionOrder({ field, request }: FieldUpdate): boolean {
  if (
    field.type !== FieldType.STATIC_DROPDOWN ||
    !('options' in request) ||
    isNil(request.options)
  ) {
    return false;
  }
  const keptIds = new Set(
    request.options.flatMap((option) => (isNil(option.id) ? [] : [option.id])),
  );
  const orderBefore = field.options
    .map((option) => option.id)
    .filter((id) => keptIds.has(id));
  const orderAfter = request.options.flatMap((option) =>
    isNil(option.id) || !orderBefore.includes(option.id) ? [] : [option.id],
  );
  return orderBefore.some((id, index) => orderAfter[index] !== id);
}

function isSortedBy({
  queryKey,
  fieldExternalId,
}: {
  queryKey: readonly unknown[];
  fieldExternalId: string;
}): boolean {
  const view = queryKey[3];
  return (
    typeof view === 'object' &&
    view !== null &&
    'sort' in view &&
    Array.isArray(view.sort) &&
    view.sort.some(
      (key: unknown) =>
        typeof key === 'object' &&
        key !== null &&
        'fieldExternalId' in key &&
        key.fieldExternalId === fieldExternalId,
    )
  );
}

function changesStoredValues({ field, request }: FieldUpdate): boolean {
  if (
    field.type !== FieldType.STATIC_DROPDOWN ||
    !('options' in request) ||
    isNil(request.options)
  ) {
    return false;
  }
  const nextValueById = new Map(
    request.options.flatMap((option) =>
      isNil(option.id) ? [] : [[option.id, option.value]],
    ),
  );
  return field.options.some(
    (option) => nextValueById.get(option.id) !== option.value,
  );
}

function withSavedOptions({
  field,
  request,
}: FieldUpdate): TableV2FieldResponse {
  if (
    field.type !== FieldType.STATIC_DROPDOWN ||
    !('options' in request) ||
    isNil(request.options)
  ) {
    return field;
  }
  return {
    ...field,
    options: request.options.map((option) => ({
      id: option.id ?? `${PENDING_OPTION_ID_PREFIX}${option.value}`,
      value: option.value,
      color: option.color ?? null,
    })),
  };
}

const PENDING_OPTION_ID_PREFIX = 'pending:';

type TableRef = {
  tableExternalId: string;
};

type OptionEditsRef = TableRef & {
  fieldExternalId: string;
};

type OptionDraft = {
  id?: string;
  value: string;
  color?: ColorName | null;
};

type FieldCreate = {
  request: CreateTableV2FieldRequest;
  position: number;
};

type FieldUpdate = {
  field: TableV2FieldResponse;
  request: UpdateTableV2FieldRequest;
};

type FieldMove = {
  field: TableV2FieldResponse;
  position: number;
};
