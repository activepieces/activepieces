import { isNil } from '@activepieces/core-utils';
import {
  Agent,
  FlowOperationType,
  PopulatedFlow,
  Table,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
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
import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { tablesV2Hooks } from '@/features/tables-v2/hooks/tables-v2-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { useNewWindow } from '@/lib/navigation-utils';
import { NEW_FLOW_QUERY_PARAM } from '@/lib/route-utils';

import { SelectedItemsMap, TreeItem } from '../lib/types';

import { getSelectedIdsByType } from './use-automations-selection';

type MutationDeps = {
  invalidateAll: () => void;
  invalidateRoot: () => void;
  invalidateFolder: (folderId: string) => void;
  clearSelection: () => void;
  treeItems: TreeItem[];
  unpinItem?: (itemId: string) => void;
};

export function useAutomationsMutations(deps: MutationDeps) {
  const openNewWindow = useNewWindow();
  const navigate = useNavigate();
  const location = useLocation();
  const projectId = authenticationSession.getProjectId() ?? '';

  const { mutate: startFromScratch, isPending: isCreateFlowPending } =
    useMutation<PopulatedFlow, Error, string | undefined>({
      mutationFn: async (folderId) => {
        return flowsApi.create({
          projectId,
          displayName: t('Untitled'),
          folderId:
            !folderId || folderId === UncategorizedFolderId
              ? undefined
              : folderId,
        });
      },
      onSuccess: (flow) => {
        deps.invalidateRoot();
        navigate(`/flows/${flow.id}?${NEW_FLOW_QUERY_PARAM}=true`);
      },
    });

  const { mutate: createTableMutation, isPending: isCreatingTable } =
    tablesV2Hooks.useCreateTable();

  const { mutate: createAgentMutation, isPending: isCreatingAgent } =
    useMutation<Agent, Error, string | undefined>({
      mutationFn: async (folderId) =>
        agentsApi.create(
          blankAgentUtils.request({
            projectId,
            folderId: toFolderId(folderId),
          }),
        ),
      onSuccess: (agent) => {
        deps.invalidateRoot();
        navigate(`/projects/${agent.projectId}/agents/${agent.id}`, {
          state: { backTo: `${location.pathname}${location.search}` },
        });
      },
      onError: () => toast.error(t('Failed to create agent')),
    });

  const { mutate: exportFlows, isPending: isExportFlowsPending } =
    flowHooks.useExportFlows();

  const { mutateAsync: deleteItem } = useMutation({
    mutationFn: async (item: TreeItem) => {
      switch (item.type) {
        case 'flow':
          await flowsApi.delete(item.id);
          break;
        case 'table':
          await tablesApi.delete(item.id);
          break;
        case 'table-v2':
          await tablesV2Api.delete({ tableExternalId: item.id });
          break;
        case 'folder':
          await foldersApi.delete(item.id);
          break;
      }
    },
    onSuccess: () => {
      deps.invalidateAll();
      toast.success(t('Item deleted successfully'));
    },
    onError: () => toast.error(t('Failed to delete item')),
  });

  const { mutateAsync: bulkDelete, isPending: isDeleting } = useMutation({
    mutationFn: async (selectedItems: SelectedItemsMap) => {
      const { flowIds, tableIds, tableV2Ids, agentIds, folderIds } =
        getSelectedIdsByType(selectedItems);
      await assertAgentsNotInUse(agentIds);
      await Promise.all([
        ...flowIds.map((id) => flowsApi.delete(id)),
        ...tableIds.map((id) => tablesApi.delete(id)),
        ...tableV2Ids.map((id) => tablesV2Api.delete({ tableExternalId: id })),
        ...agentIds.map((id) => agentsApi.delete(id)),
      ]);
      await Promise.all(folderIds.map((id) => foldersApi.delete(id)));
    },
    onSuccess: () => {
      deps.clearSelection();
      deps.invalidateAll();
      toast.success(t('Items deleted successfully'));
    },
    onError: () => deps.invalidateAll(),
  });

  const { mutateAsync: bulkMoveTo, isPending: isBulkMoving } = useMutation({
    mutationFn: async ({
      selectedItems,
      targetFolderId,
    }: {
      selectedItems: SelectedItemsMap;
      targetFolderId: string;
    }) => {
      const { flowIds, tableIds, tableV2Ids, agentIds } =
        getSelectedIdsByType(selectedItems);
      const folderId = toFolderId(targetFolderId);
      await Promise.all([
        ...agentIds.map((id) =>
          agentsApi.update(id, { folderId, goLive: false }),
        ),
        ...flowIds.map((id) =>
          flowsApi.update(id, {
            type: FlowOperationType.CHANGE_FOLDER,
            request: { folderId },
          }),
        ),
        ...tableIds.map((id) => tablesApi.update(id, { folderId })),
        ...tableV2Ids.map((id) =>
          tablesV2Api.update({
            tableExternalId: id,
            request: { folderId },
          }),
        ),
      ]);
    },
    onSuccess: (_data, { selectedItems, targetFolderId }) => {
      if (targetFolderId && targetFolderId !== UncategorizedFolderId) {
        for (const [id] of selectedItems) {
          deps.unpinItem?.(id);
        }
      }
      deps.clearSelection();
      deps.invalidateAll();
      toast.success(t('Items moved successfully'));
    },
    onError: () => toast.error(t('Failed to move items')),
  });

  const { mutateAsync: rename, isPending: isRenaming } = useMutation({
    mutationFn: async ({
      item,
      newName,
    }: {
      item: TreeItem;
      newName: string;
    }) => {
      if (item.type === 'flow') {
        await flowsApi.update(item.id, {
          type: FlowOperationType.CHANGE_NAME,
          request: { displayName: newName },
        });
      } else if (item.type === 'table') {
        await tablesApi.update(item.id, { name: newName });
      } else if (item.type === 'table-v2') {
        await tablesV2Api.update({
          tableExternalId: item.id,
          request: { name: newName },
        });
      } else if (item.type === 'agent') {
        await agentsApi.update(item.id, {
          displayName: newName,
          goLive: false,
        });
      } else if (item.type === 'folder') {
        await foldersApi.renameFolder(item.id, { displayName: newName });
      }
    },
    onSuccess: () => {
      deps.invalidateAll();
      toast.success(t('Renamed successfully'));
    },
    onError: () => toast.error(t('Failed to rename item')),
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
      deps.invalidateAll();
      toast.success(t('Flow duplicated successfully'));
    },
    onError: () => toast.error(t('Failed to duplicate flow')),
  });

  const { mutate: moveItem, isPending: isMovingItem } = useMutation({
    mutationFn: async ({
      item,
      targetFolderId,
    }: {
      item: TreeItem;
      targetFolderId: string;
    }) => {
      const folderId = toFolderId(targetFolderId);
      if (item.type === 'flow') {
        await flowsApi.update(item.id, {
          type: FlowOperationType.CHANGE_FOLDER,
          request: { folderId },
        });
      } else if (item.type === 'table') {
        await tablesApi.update(item.id, { folderId });
      } else if (item.type === 'table-v2') {
        await tablesV2Api.update({
          tableExternalId: item.id,
          request: { folderId },
        });
      } else if (item.type === 'agent') {
        await agentsApi.update(item.id, { folderId, goLive: false });
      }
    },
    onSuccess: (_data, { item, targetFolderId }) => {
      if (targetFolderId && targetFolderId !== UncategorizedFolderId) {
        deps.unpinItem?.(item.id);
      }
      deps.invalidateAll();
      toast.success(t('Moved successfully'));
    },
    onError: () => toast.error(t('Failed to move item')),
  });

  const { mutate: exportTable, isPending: isExportingTable } = useMutation({
    mutationFn: async (table: Table) => {
      const exported = await tablesApi.export(table.id);
      tablesUtils.exportTables([exported]);
    },
    onSuccess: () => toast.success(t('Table has been exported.')),
    onError: () => toast.error(t('Failed to export table')),
  });

  const handleBulkExport = useCallback(
    (selectedItems: SelectedItemsMap) => {
      const { flowIds, tableIds } = getSelectedIdsByType(selectedItems);

      if (flowIds.length > 0) {
        const flowsById = new Map(
          deps.treeItems
            .filter(isFlowTreeItem)
            .map((item) => [item.id, item.data]),
        );
        const flowsToExport = flowIds
          .map((id) => flowsById.get(id))
          .filter((flow): flow is PopulatedFlow => !isNil(flow));
        if (flowsToExport.length > 0) {
          exportFlows(flowsToExport);
        }
      }

      if (tableIds.length > 0) {
        const tables = tableIds.map((id) => ({ id } as Table));
        Promise.all(tables.map((tbl) => tablesApi.export(tbl.id)))
          .then((exported) => {
            tablesUtils.exportTables(exported);
            toast.success(
              exported.length === 1
                ? t('Table has been exported.')
                : t('Tables have been exported.'),
            );
          })
          .catch(() => toast.error(t('Failed to export tables')));
      }

      deps.clearSelection();
    },
    [deps, exportFlows],
  );

  const handleExportFlow = useCallback(
    (flow: PopulatedFlow) => {
      exportFlows([flow]);
    },
    [exportFlows],
  );

  return {
    createFlow: (folderId?: string) => startFromScratch(folderId),
    createTable: (name: string, folderId?: string) =>
      createTableMutation({ name, folderId }),
    createAgent: (folderId?: string) => createAgentMutation(folderId),
    isCreateFlowPending,
    isCreatingTable,
    isCreatingAgent,
    handleDeleteItem: deleteItem,
    handleBulkDelete: bulkDelete,
    handleBulkMoveTo: (
      selectedItems: SelectedItemsMap,
      targetFolderId: string,
    ) => bulkMoveTo({ selectedItems, targetFolderId }),
    handleBulkExport,
    handleRename: (item: TreeItem, newName: string) =>
      rename({ item, newName }),
    handleDuplicateFlow: duplicateFlow,
    handleMoveItem: (item: TreeItem, targetFolderId: string) =>
      moveItem({ item, targetFolderId }),
    handleExportFlow,
    handleExportTable: exportTable,
    isDeleting,
    isMoving: isBulkMoving || isMovingItem,
    isRenaming,
    isDuplicating,
    isExporting: isExportFlowsPending || isExportingTable,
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

function isFlowTreeItem(
  item: TreeItem,
): item is TreeItem & { data: PopulatedFlow } {
  return item.type === 'flow' && !isNil(item.data);
}
