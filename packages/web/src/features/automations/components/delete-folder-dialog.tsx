import { FolderDto } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import i18n, { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { useAgentsAvailable } from '@/features/agents';

import { automationsAgentsApi } from '../api/agents-list';

export const DeleteFolderDialog = ({
  folder,
  projectId,
  onOpenChange,
  onConfirm,
}: {
  folder: FolderDto | null;
  projectId: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (folder: FolderDto) => Promise<void>;
}) => {
  const agentsAvailable = useAgentsAvailable();
  const agentsQuery = useQuery({
    queryKey: ['folder-agent-count', projectId, folder?.id],
    queryFn: () => countAgentsInFolder({ projectId, folderId: folder!.id }),
    enabled: agentsAvailable && folder !== null,
  });
  const agentCount = agentsQuery.data ?? 0;

  if (folder === null) {
    return null;
  }

  return (
    <ConfirmationDeleteDialog
      open={true}
      onOpenChange={onOpenChange}
      title={t('Delete folder "{name}"?', { name: folder.displayName })}
      message={describeContents({
        flows: folder.numberOfFlows,
        tables: folder.numberOfTables,
        agents: agentCount,
      })}
      mutationFn={() => onConfirm(folder)}
      buttonText={t('Delete folder')}
      warning={
        agentsQuery.isError
          ? t(
              "Couldn't count the agents in this folder. Any agents in it also move to No folder.",
            )
          : undefined
      }
      confirmDisabled={agentsAvailable && agentsQuery.isLoading}
      keepOpenOnOutsideClick
      showToast
      entityName={folder.displayName}
      successVerb="deleted"
    />
  );
};

function describeContents({
  flows,
  tables,
  agents,
}: {
  flows: number;
  tables: number;
  agents: number;
}): string {
  const parts = [
    flows > 0
      ? t('{count, plural, =1 {1 flow} other {# flows}}', { count: flows })
      : null,
    tables > 0
      ? t('{count, plural, =1 {1 table} other {# tables}}', { count: tables })
      : null,
    agents > 0
      ? t('{count, plural, =1 {1 agent} other {# agents}}', { count: agents })
      : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) {
    return t('The folder is empty.');
  }
  const items = new Intl.ListFormat(i18n.language, {
    style: 'long',
    type: 'conjunction',
  }).format(parts);
  return t('{items} will move to No folder. Nothing inside is deleted.', {
    items,
  });
}

async function countAgentsInFolder({
  projectId,
  folderId,
}: {
  projectId: string;
  folderId: string;
}): Promise<number> {
  const agents = await automationsAgentsApi.listAll({ projectId });
  return agents.filter((agent) => agent.folderId === folderId).length;
}
