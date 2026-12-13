import {
  FlowOperationType,
  PopulatedFlow,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { flowHooks, flowsApi } from '@/features/flows';
import { tablesApi, tablesUtils } from '@/features/tables';
import { useNewWindow } from '@/lib/navigation-utils';

import { AllItemsEntry } from '../lib/all-items-entries';
import { bulkUtils } from '../lib/bulk-utils';

import { ALL_ITEMS_KEY } from './use-all-items';

export function useAllItemsActions({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const openNewWindow = useNewWindow();
  const refresh = () =>
    Promise.all(
      LIST_KINDS.map((kind) =>
        queryClient.invalidateQueries({ queryKey: [...ALL_ITEMS_KEY, kind] }),
      ),
    );
  const { mutate: exportFlows, isPending: isExportingFlows } =
    flowHooks.useExportFlows();

  const remove = useMutation({
    mutationFn: async (entries: AllItemsEntry[]) => {
      await bulkUtils.settleAll(entries.map((entry) => deleteEntry(entry)));
    },
    onSuccess: (_data, entries) => {
      onDone();
      toast.success(
        entries.length === 1 ? t('Deleted') : t('Items deleted successfully'),
      );
    },
    onSettled: () => refresh(),
  });

  const move = useMutation({
    mutationFn: async ({
      entries,
      folderId,
    }: {
      entries: AllItemsEntry[];
      folderId: string;
    }) => {
      const target =
        folderId === '' || folderId === UncategorizedFolderId ? null : folderId;
      await bulkUtils.settleAll(
        entries.map((entry) => moveEntry({ entry, folderId: target })),
      );
    },
    onSuccess: () => {
      onDone();
      toast.success(t('Moved successfully'));
    },
    onError: () => toast.error(t('Failed to move items')),
    onSettled: () => refresh(),
  });

  const rename = useMutation({
    mutationFn: ({ entry, name }: { entry: AllItemsEntry; name: string }) =>
      renameEntry({ entry, name }),
    onSuccess: () => toast.success(t('Renamed successfully')),
    onError: () => toast.error(t('Failed to rename item')),
    onSettled: () => refresh(),
  });

  const duplicate = useMutation({
    mutationFn: async (listed: PopulatedFlow) => {
      const flow = await flowsApi.get(listed.id);
      const displayName = `${flow.version.displayName} - Copy`;
      const created = await flowsApi.create({
        displayName,
        projectId: flow.projectId,
        folderId: flow.folderId ?? undefined,
      });
      return flowsApi.update(created.id, {
        type: FlowOperationType.IMPORT_FLOW,
        request: {
          displayName,
          trigger: flow.version.trigger,
          schemaVersion: flow.version.schemaVersion,
          notes: flow.version.notes,
        },
      });
    },
    onSuccess: (flow) => {
      openNewWindow(`/projects/${flow.projectId}/flows/${flow.id}`);
      toast.success(t('Flow duplicated successfully'));
    },
    onError: () => toast.error(t('Failed to duplicate flow')),
    onSettled: () => refresh(),
  });

  const exportTables = useMutation({
    mutationFn: async (tableIds: string[]) => {
      const exported = await Promise.all(
        tableIds.map((tableId) => tablesApi.export(tableId)),
      );
      tablesUtils.exportTables(exported);
      return exported.length;
    },
    onSuccess: (count) =>
      toast.success(
        count === 1
          ? t('Table has been exported.')
          : t('Tables have been exported.'),
      ),
    onError: () => toast.error(t('Failed to export tables')),
  });

  const exportEntries = (entries: AllItemsEntry[]) => {
    const flows = entries.flatMap((entry) =>
      entry.kind === 'flow' ? [entry.item.flow] : [],
    );
    const tableIds = entries.flatMap((entry) =>
      entry.kind === 'table' ? [entry.item.table.id] : [],
    );
    if (flows.length > 0) exportFlows(flows);
    if (tableIds.length > 0) exportTables.mutate(tableIds);
    onDone();
  };

  return {
    remove,
    move,
    rename,
    duplicate,
    exportEntries,
    isExporting: isExportingFlows || exportTables.isPending,
  };
}

async function deleteEntry(entry: AllItemsEntry): Promise<void> {
  switch (entry.kind) {
    case 'flow':
      await flowsApi.delete(entry.item.flow.id);
      return;
    case 'table':
      await tablesApi.delete(entry.item.table.id);
      return;
  }
}

async function moveEntry({
  entry,
  folderId,
}: {
  entry: AllItemsEntry;
  folderId: string | null;
}): Promise<void> {
  switch (entry.kind) {
    case 'flow':
      await flowsApi.update(entry.item.flow.id, {
        type: FlowOperationType.CHANGE_FOLDER,
        request: { folderId },
      });
      return;
    case 'table':
      await tablesApi.update(entry.item.table.id, { folderId });
      return;
  }
}

async function renameEntry({
  entry,
  name,
}: {
  entry: AllItemsEntry;
  name: string;
}): Promise<void> {
  switch (entry.kind) {
    case 'flow':
      await flowsApi.update(entry.item.flow.id, {
        type: FlowOperationType.CHANGE_NAME,
        request: { displayName: name },
      });
      return;
    case 'table':
      await tablesApi.update(entry.item.table.id, { name });
      return;
  }
}

const LIST_KINDS = ['flows', 'tables'];

export type AllItemsActions = ReturnType<typeof useAllItemsActions>;
