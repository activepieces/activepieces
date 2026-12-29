import { apId, ErrorCode } from '@activepieces/core-utils';
import {
  ApFlagId,
  CreateTableV2FieldRequest,
  FieldType,
  isNil,
  TableV2FieldOptionResponse,
  TableV2FieldResponse,
} from '@activepieces/shared';
import {
  MutateOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { internalErrorToast } from '@/components/ui/sonner';
import { flagsHooks } from '@/hooks/flags-hooks';
import { api } from '@/lib/api';

import { tablesV2Api } from '../api/tables-v2-api';
import {
  FieldMove,
  FieldUpdate,
  tableV2FieldUpdates,
} from '../lib/table-v2-field-updates';
import { HistoryEntry, HistoryEntryKind } from '../lib/table-v2-history';
import { tableV2OptionColor } from '../lib/table-v2-option-color';
import { tableV2PendingChanges } from '../lib/table-v2-pending-changes';
import { tableV2SaveErrors } from '../lib/table-v2-save-errors';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

import { tablesV2UiHooks } from './tables-v2-ui-hooks';

function useCreateFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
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
    onError: (error) => {
      if (api.isApError(error, ErrorCode.TABLES_LIMIT_EXCEEDED)) {
        toast.error(
          t(
            'This table cannot take more fields. Too many fields were added and deleted over time.',
          ),
        );
        return;
      }
      internalErrorToast();
    },
  });
}

function useUpdateFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  const applyOptionNameChangesToFilters =
    tablesV2UiHooks.useTableViewStateContext(
      (state) => state.applyOptionNameChangesToFilters,
    );
  const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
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
            ? tableV2FieldUpdates.applyFieldUpdateRequest({
                field: candidate,
                request,
              })
            : candidate,
        ),
      );
      const optionNameChanges =
        tableV2FieldUpdates.findRenamedOrDeletedOptionNames({
          field,
          request,
        });
      if (!isNil(optionNameChanges)) {
        applyOptionNameChangesToFilters(optionNameChanges);
      }
    },
    onSuccess: (_updated, { field, request }) => {
      if (
        tableV2FieldUpdates.didOptionsGetAddedDeletedOrRenamed({
          field,
          request,
        })
      ) {
        queryClient
          .invalidateQueries({
            queryKey: tablesV2QueryKeys.records({ tableExternalId }),
          })
          .catch(() => undefined);
      } else if (tableV2FieldUpdates.reordersOptions({ field, request })) {
        queryClient
          .invalidateQueries({
            queryKey: tablesV2QueryKeys.records({ tableExternalId }),
            predicate: (query) =>
              tableV2FieldUpdates.isSortedBy({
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
}

function useDeleteFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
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
}

function useRestoreFieldWithoutHistoryEntry() {
  const tableExternalId = tablesV2UiHooks.useTableExternalId();
  const queryClient = useQueryClient();
  return useMutation({
    ...tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
    mutationFn: (field: TableV2FieldResponse) =>
      tablesV2Api.restoreField({
        tableExternalId,
        fieldExternalId: field.externalId,
      }),
    onSuccess: () => {
      queryClient
        .invalidateQueries({
          queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
        })
        .catch(() => undefined);
      queryClient
        .invalidateQueries({
          queryKey: tablesV2QueryKeys.records({ tableExternalId }),
        })
        .catch(() => undefined);
    },
    onError: () => internalErrorToast(),
  });
}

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
  useCreateFieldWithoutHistoryEntry,
  useUpdateFieldWithoutHistoryEntry,
  useDeleteFieldWithoutHistoryEntry,
  useRestoreFieldWithoutHistoryEntry,
  useMoveFieldWithoutHistoryEntry,

  useCreateField: () => {
    const addHistoryEntry = useAddHistoryEntry();
    const { mutateAsync: createField } = useCreateFieldWithoutHistoryEntry();
    return {
      mutate: (
        fieldCreate: FieldCreate,
        options?: MutateOptions<TableV2FieldResponse, Error, FieldCreate>,
      ) => {
        const createdField = createField(fieldCreate, options).catch(
          () => null,
        );
        addHistoryEntry({
          entry: { kind: HistoryEntryKind.FIELD_CREATED, createdField },
        });
      },
    };
  },

  useFieldLimit: () => {
    const fieldCount = tablesV2UiHooks.useLoadedFields().length;
    const { data: maxFields } = flagsHooks.useFlag<number>(
      ApFlagId.MAX_FIELDS_PER_TABLE,
    );
    return {
      maxFields,
      isFieldLimitReached: !isNil(maxFields) && fieldCount >= maxFields,
    };
  },

  useUpdateField: () => {
    const addHistoryEntry = useAddHistoryEntry();
    const { mutate: updateField } = useUpdateFieldWithoutHistoryEntry();
    return {
      mutate: (fieldUpdate: FieldUpdate) => {
        const undoRequest =
          tableV2FieldUpdates.buildUndoFieldUpdateRequest(fieldUpdate);
        updateField(fieldUpdate);
        addHistoryEntry({
          entry: {
            kind: HistoryEntryKind.FIELD_UPDATED,
            fieldUpdate,
            undoRequest,
          },
        });
      },
    };
  },

  useOptionEdits: ({ fieldExternalId }: { fieldExternalId: string }) => {
    const queryClient = useQueryClient();
    const tableExternalId = tablesV2UiHooks.useTableExternalId();
    const { mutate: updateField } = tablesV2FieldHooks.useUpdateField();

    function saveOptions(
      buildOptions: (
        options: TableV2FieldOptionResponse[],
      ) => TableV2FieldOptionResponse[],
    ): boolean {
      const field = queryClient
        .getQueryData<TableV2FieldResponse[]>(
          tablesV2QueryKeys.fields({ tableExternalId }),
        )
        ?.find((candidate) => candidate.externalId === fieldExternalId);
      if (isNil(field) || field.type !== FieldType.STATIC_DROPDOWN) {
        return false;
      }
      updateField({
        field,
        request: {
          type: FieldType.STATIC_DROPDOWN,
          settings: { options: buildOptions(field.options) },
        },
      });
      return true;
    }

    return {
      add: (value: string) =>
        saveOptions((options) => [
          ...options,
          {
            id: apId(),
            value,
            color: tableV2OptionColor.pickNextUnusedColor(options),
          },
        ]),
      update: (option: TableV2FieldOptionResponse) =>
        saveOptions((options) =>
          options.map((other) => (other.id === option.id ? option : other)),
        ),
      remove: (optionId: string) =>
        saveOptions((options) =>
          options.filter((option) => option.id !== optionId),
        ),
      reorder: (orderedOptions: TableV2FieldOptionResponse[]) =>
        saveOptions(() => orderedOptions),
    };
  },

  useDeleteField: () => {
    const addHistoryEntry = useAddHistoryEntry();
    const { mutateAsync: deleteField } = useDeleteFieldWithoutHistoryEntry();
    return {
      mutateAsync: (field: TableV2FieldResponse) => {
        addHistoryEntry({
          entry: { kind: HistoryEntryKind.FIELD_DELETED, field },
        });
        return deleteField(field);
      },
    };
  },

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

type FieldCreate = {
  request: CreateTableV2FieldRequest;
  position: number;
};
