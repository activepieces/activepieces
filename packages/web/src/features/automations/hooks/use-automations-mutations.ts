import { isNil } from '@activepieces/core-utils';
import {
  Agent,
  FlowOperationType,
  PopulatedFlow,
  Table,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { agentsApi } from '@/features/agents/api/agents';
import { describeUsage } from '@/features/agents/delete-agent-dialog';
import { blankAgentUtils } from '@/features/agents/lib/blank-agent';
import { flowsApi } from '@/features/flows/api/flows-api';
import { flowHooks } from '@/features/flows/hooks/flow-hooks';
import { foldersApi } from '@/features/folders/api/folders-api';
import { tablesUtils } from '@/features/tables';
import { tablesApi } from '@/features/tables/api/tables-api';
import { tableHooks } from '@/features/tables/hooks/table-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { useNewWindow } from '@/lib/navigation-utils';
import { NEW_FLOW_QUERY_PARAM, NEW_TABLE_QUERY_PARAM } from '@/lib/route-utils';

import { ListItem, SelectedItemsMap } from '../lib/types';

import { getSelectedIdsByType } from './use-automations-selection';

export function useAutomationsMutations({
  invalidateAll,
  clearSelection,
  unpinItem,
}: {
  invalidateAll: () => void;
  clearSelection: () => void;
  unpinItem: (itemId: string) => void;
}) {
  const openNewWindow = useNewWindow();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const projectId = authenticationSession.getProjectId() ?? '';

  const { mutate: createFlow, isPending: isCreatingFlow } = useMutation<
    PopulatedFlow,
    Error,
    string | undefined
  >({
    mutationFn: async (folderId) =>
      flowsApi.create({
        projectId,
        displayName: t('Untitled'),
        folderId: toFolderId(folderId) ?? undefined,
      }),
    onSuccess: (flow) => {
      invalidateAll();
      navigate(`/flows/${flow.id}?${NEW_FLOW_QUERY_PARAM}=true`);
    },
    onError: () => toast.error(t("Couldn't create the flow. Try again.")),
    meta: { inlineError: true },
  });

  const { mutate: createTable, isPending: isCreatingTable } = useMutation<
    Table,
    Error,
    string | undefined
  >({
    mutationFn: async (folderId) =>
      tableHooks.createTableWithDefaults({
        name: t('New Table'),
        folderId: toFolderId(folderId) ?? undefined,
        projectId,
      }),
    onSuccess: (table) => {
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      invalidateAll();
      navigate(
        `/projects/${projectId}/tables/${table.id}?${NEW_TABLE_QUERY_PARAM}=true`,
      );
    },
    onError: () => toast.error(t("Couldn't create the table. Try again.")),
    meta: { inlineError: true },
  });

  const { mutate: createAgent, isPending: isCreatingAgent } = useMutation<
    Agent,
    Error,
    string | undefined
  >({
    mutationFn: async (folderId) =>
      agentsApi.create(
        blankAgentUtils.request({ projectId, folderId: toFolderId(folderId) }),
      ),
    onSuccess: (agent) => {
      invalidateAll();
      navigate(`/projects/${agent.projectId}/agents/${agent.id}`, {
        state: { backTo: `${location.pathname}${location.search}` },
        onError: () => toast.error(t("Couldn't create the agent. Try again.")),
    meta: { inlineError: true },
  });
    },
  });

  const { mutate: exportFlows, isPending: isExportingFlows } =
    flowHooks.useExportFlows();

  const deleteItem = useCallback(
    async (item: ListItem) => {
      if (item.type === 'flow') {
        await flowsApi.delete(item.id);
      } else if (item.type === 'table') {
        await tablesApi.delete(item.id);
      }
      unpinItem(item.id);
      invalidateAll();
    },
    [invalidateAll, unpinItem],
  );

  const bulkDelete = useCallback(
    async (selectedItems: SelectedItemsMap) => {
      const { flowIds, tableIds, agentIds } =
        getSelectedIdsByType(selectedItems);
      await assertAgentsNotInUse(agentIds);
      const results = await Promise.allSettled([
        ...flowIds.map((id) => flowsApi.delete(id)),
        ...tableIds.map((id) => tablesApi.delete(id)),
        ...agentIds.map((id) => agentsApi.delete(id)),
      ]);
      [...flowIds, ...tableIds, ...agentIds].forEach((id) => unpinItem(id));
      invalidateAll();
      const rejected = results.find(
        (result): result is PromiseRejectedResult =>
          result.status === 'rejected',
      );
      if (rejected) {
        throw rejected.reason;
      }
      clearSelection();
      toast.success(
        t('{count, plural, =1 {1 item deleted} other {# items deleted}}', {
          count: results.length,
        }),
      );
    },
    [clearSelection, invalidateAll, unpinItem],
  );

  const { mutateAsync: moveItems, isPending: isMoving } = useMutation({
    mutationFn: async ({
      items,
      targetFolderId,
    }: {
      items: ListItem[];
      targetFolderId: string;
    }) => {
      const folderId = toFolderId(targetFolderId);
      await Promise.all(
        items.map((item) => {
          switch (item.type) {
            case 'flow':
              return flowsApi.update(item.id, {
                type: FlowOperationType.CHANGE_FOLDER,
                request: { folderId },
                onError: () => toast.error(t("Couldn't move. Try again.")),
    meta: { inlineError: true },
  });
            case 'table':
              return tablesApi.update(item.id, { folderId });
            case 'agent':
              return agentsApi.update(item.id, { folderId, goLive: false });
          }
        }),
      );
    },
    onSuccess: (_data, { items }) => {
      clearSelection();
      invalidateAll();
      toast.success(
        t('{count, plural, =1 {1 item moved} other {# items moved}}', {
          count: items.length,
        }),
      );
    },
  });

  const { mutateAsync: renameItem, isPending: isRenaming } = useMutation({
    mutationFn: async ({
      target,
      newName,
    }: {
      target: RenameTarget;
      newName: string;
    }) => {
      switch (target.type) {
        case 'flow':
          await flowsApi.update(target.id, {
            type: FlowOperationType.CHANGE_NAME,
            request: { displayName: newName },
          });
          break;
        case 'table':
          await tablesApi.update(target.id, { name: newName });
          break;
        case 'agent':
          await agentsApi.update(target.id, {
            displayName: newName,
            goLive: false,
          });
          break;
        case 'folder':
          await foldersApi.renameFolder(target.id, { displayName: newName });
          break;
      }
    },
    onSuccess: () => invalidateAll(),
    onError: () => toast.error(t("Couldn't rename. Try again.")),
    meta: {
      inlineError: true,
      success: ({ newName }: { newName: string }) => ({
        verb: 'updated',
        name: newName,
      }),
    },
  });

  const { mutate: duplicateFlow, isPending: isDuplicating } = useMutation({
    mutationFn: async (flow: PopulatedFlow) => {
      const { version } = await flowsApi.get(flow.id);
      const displayName = `${version.displayName} - Copy`;
      const createdFlow = await flowsApi.create({
        displayName,
        projectId: flow.projectId,
        folderId: flow.folderId ?? undefined,
      });
      return flowsApi.update(createdFlow.id, {
        type: FlowOperationType.IMPORT_FLOW,
        request: {
          displayName,
          trigger: version.trigger,
          schemaVersion: version.schemaVersion,
          notes: version.notes,
        },
      });
    },
    onSuccess: (data) => {
      openNewWindow(`/flows/${data.id}`);
      invalidateAll();
      toast.success(t('Flow duplicated'));
    },
  });

  const { mutate: exportTable, isPending: isExportingTable } = useMutation({
    mutationFn: async (tables: Pick<Table, 'id'>[]) => {
      const exported = await Promise.all(
        tables.map((table) => tablesApi.export(table.id)),
      );
      tablesUtils.exportTables(exported);
      return exported.length;
    },
    onSuccess: (count) =>
      toast.success(
        t('{count, plural, =1 {Table exported} other {# tables exported}}', {
          count,
        }),
      ),
  });

  const deleteFolder = useCallback(
    async (folderId: string) => {
      await foldersApi.delete(folderId);
      invalidateAll();
    },
    [invalidateAll],
  );

  const bulkExport = useCallback(
    (selectedItems: SelectedItemsMap) => {
      const items = [...selectedItems.values()];
      const flows = items
        .filter((item) => item.type === 'flow')
        .map((item) => item.data);
      const tables = items
        .filter((item) => item.type === 'table')
        .map((item) => ({ id: item.id }));
      if (flows.length > 0) exportFlows(flows);
      if (tables.length > 0) exportTable(tables);
      clearSelection();
    },
    [clearSelection, exportFlows, exportTable],
  );

  return {
    createFlow: (folderId?: string) => createFlow(folderId),
    createTable: (folderId?: string) => createTable(folderId),
    createAgent: (folderId?: string) => createAgent(folderId),
    isCreating: isCreatingFlow || isCreatingTable || isCreatingAgent,
    deleteItem,
    bulkDelete,
    moveItems: (items: ListItem[], targetFolderId: string) =>
      moveItems({ items, targetFolderId }),
    renameItem: (target: RenameTarget, newName: string) =>
      renameItem({ target, newName: newName.trim() }),
    duplicateFlow,
    exportFlow: (flow: PopulatedFlow) => exportFlows([flow]),
    exportTable: (table: Table) => exportTable([table]),
    bulkExport,
    deleteFolder,
    isMoving,
    isRenaming,
    isDuplicating,
    isExporting: isExportingFlows || isExportingTable,
  };
}

async function assertAgentsNotInUse(agentIds: string[]): Promise<void> {
  const agents = await Promise.all(
    agentIds.map((id) => agentsApi.get(id, { includeUsage: true })),
  );
  const inUse = agents.find(
    (agent) => (agent.publishedFlowsUsingAgent?.total ?? 0) > 0,
  );
  if (inUse) {
    throw new Error(
      t('{name} cannot be deleted. {usage}', {
        name: inUse.displayName,
        usage: describeUsage(inUse.publishedFlowsUsingAgent),
      }),
    );
  }
}

function toFolderId(folderId: string | undefined): string | null {
  return isNil(folderId) ||
    folderId === '' ||
    folderId === UncategorizedFolderId
    ? null
    : folderId;
}

export type RenameTarget = {
  type: 'flow' | 'table' | 'agent' | 'folder';
  id: string;
  name: string;
};
