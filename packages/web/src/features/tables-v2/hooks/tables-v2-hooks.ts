import { ErrorCode, Permission } from '@activepieces/core-utils';
import {
  FieldType,
  TableV2,
  TableV2FieldResponse,
  tryCatch,
  UncategorizedFolderId,
} from '@activepieces/shared';
import {
  MutationState,
  QueryClient,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { internalErrorToast } from '@/components/ui/sonner';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/route-utils';

import { tablesV2Api } from '../api/tables-v2-api';
import { tablesV2QueryKeys } from '../lib/tables-v2-query-keys';

const MAX_QUERY_RETRIES = 3;
const AUTOMATIONS_QUERY_KEYS = [
  'root-tables-v2',
  'folders',
  'all-folder-contents',
];

function invalidateAutomationsLists(queryClient: QueryClient) {
  AUTOMATIONS_QUERY_KEYS.forEach((queryKey) =>
    queryClient
      .invalidateQueries({ queryKey: [queryKey] })
      .catch(() => undefined),
  );
}

function retryUnlessTableNotFound(failureCount: number, error: Error) {
  return (
    !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) &&
    failureCount < MAX_QUERY_RETRIES
  );
}

export const tablesV2Hooks = {
  useCanEditTable: () => useAuthorization().checkAccess(Permission.WRITE_TABLE),

  useTable: ({ tableExternalId }: { tableExternalId: string }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
      retry: retryUnlessTableNotFound,
    }),

  useCreateTable: () => {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    return useMutation({
      mutationFn: async ({
        name,
        folderId,
      }: {
        name: string;
        folderId?: string;
      }) => {
        const table = await tablesV2Api.create({
          name,
          folderId: folderId === UncategorizedFolderId ? null : folderId,
        });
        const { error } = await tryCatch(() =>
          tablesV2Api.createField({
            tableExternalId: table.externalId,
            request: {
              name: t('Name'),
              type: FieldType.TEXT,
              description: null,
            },
          }),
        );
        if (error) {
          internalErrorToast();
        }
        return table;
      },
      onSuccess: async (table) => {
        await Promise.all(
          AUTOMATIONS_QUERY_KEYS.map((queryKey) =>
            queryClient.invalidateQueries({ queryKey: [queryKey] }),
          ),
        );
        navigate(
          authenticationSession.appendProjectRoutePrefix(
            `/tables-v2/${table.externalId}`,
          ),
        );
      },
      onError: () => internalErrorToast(),
    });
  },

  useRenameTable: ({ tableExternalId }: { tableExternalId: string }) => {
    const queryClient = useQueryClient();
    const tableKey = tablesV2QueryKeys.table({ tableExternalId });
    return useMutation({
      ...tablesV2QueryKeys.pendingChangesQueue({ tableExternalId }),
      mutationFn: (name: string) =>
        tablesV2Api.update({ tableExternalId, request: { name } }),
      onMutate: (name) => {
        const previousTable = queryClient.getQueryData<TableV2>(tableKey);
        queryClient.setQueryData<TableV2>(tableKey, (table) =>
          table ? { ...table, name } : table,
        );
        return { previousTable };
      },
      onSuccess: (table) => {
        queryClient.setQueryData<TableV2>(tableKey, table);
        invalidateAutomationsLists(queryClient);
      },
      onError: (_error, _name, context) => {
        queryClient.setQueryData<TableV2>(tableKey, context?.previousTable);
        internalErrorToast();
      },
    });
  },

  useDeleteTable: ({ tableExternalId }: { tableExternalId: string }) => {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    return useMutation({
      mutationFn: () => tablesV2Api.delete({ tableExternalId }),
      onSuccess: () => {
        navigate(
          authenticationSession.appendProjectRoutePrefix(
            routesThatRequireProjectId.automations,
          ),
        );
        invalidateAutomationsLists(queryClient);
        toast.success(t('Item deleted successfully'));
      },
      onError: () => internalErrorToast(),
    });
  },

  useSaveStatus: ({
    tableExternalId,
  }: {
    tableExternalId: string;
  }): SaveStatus => {
    const mutationKey = tablesV2QueryKeys.pendingChanges({ tableExternalId });
    const isSaving = useIsMutating({ mutationKey }) > 0;
    const lastSave = useMutationState({
      filters: { mutationKey },
      select: (mutation) => mutation.state,
    }).at(-1);
    return { isSaving, lastSave };
  },

  useWarnBeforeLeavingWhileSaving: ({
    tableExternalId,
  }: {
    tableExternalId: string;
  }) => {
    const isSaving =
      useIsMutating({
        mutationKey: tablesV2QueryKeys.pendingChanges({ tableExternalId }),
      }) > 0;
    useEffect(() => {
      if (!isSaving) {
        return;
      }
      const warnBeforeUnload = (event: BeforeUnloadEvent) => {
        event.preventDefault();
      };
      window.addEventListener('beforeunload', warnBeforeUnload);
      return () => window.removeEventListener('beforeunload', warnBeforeUnload);
    }, [isSaving]);
  },

  useFields: <TSelected = TableV2FieldResponse[]>({
    tableExternalId,
    refetchOnMount = 'always',
    select,
  }: {
    tableExternalId: string;
    refetchOnMount?: boolean | 'always';
    select?: (fields: TableV2FieldResponse[]) => TSelected;
  }) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount,
      retry: retryUnlessTableNotFound,
      select,
    }),
};

export type SaveStatus = {
  isSaving: boolean;
  lastSave: MutationState | undefined;
};
