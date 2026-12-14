import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { t } from 'i18next';

import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { appConnectionsApi } from '@/features/connections';
import { globalConnectionsApi } from '@/features/connections/api/global-connections';
import { AdminControl } from '@/lib/admin-control';

import { connectionLabels } from './connection-labels';

const isGlobal = connectionLabels.isGlobal;

async function deleteConnection(connection: AppConnectionWithoutSensitiveData) {
  await (isGlobal(connection)
    ? globalConnectionsApi.delete(connection.id)
    : appConnectionsApi.delete(connection.id));
}

function DeletePlatformConnectionDialog({
  connection,
  open,
  onOpenChange,
  onDeleted,
}: DeletePlatformConnectionDialogProps) {
  return (
    <DeleteConnectionsDialog
      connections={[connection]}
      open={open}
      onOpenChange={onOpenChange}
      title={t('Delete {name}?', { name: connection.displayName })}
      message={t("Deleting can't be undone.")}
      usageMessage={deleteUsageMessage}
      buttonText={t('Delete connection')}
      controlId={AdminControl.CONNECTIONS_CONNECTION_DELETE_CONFIRM}
      mutationFn={async () => {
        await deleteConnection(connection);
        onDeleted();
      }}
    />
  );
}

function deleteUsageMessage({
  flowCount,
  agentCount,
}: {
  flowCount: number;
  agentCount: number;
}) {
  if (flowCount === 0 && agentCount === 0) {
    return t("Deleting can't be undone.");
  }
  if (agentCount === 0) {
    return t(
      "{count, plural, =1 {1 flow uses this connection and will fail until a builder picks a new connection. Deleting can't be undone.} other {# flows use this connection and will fail until a builder picks a new connection. Deleting can't be undone.}}",
      { count: flowCount },
    );
  }
  return t(
    "{usage} use this connection and will fail until a builder picks a new connection. Deleting can't be undone.",
    { usage: connectionLabels.usage({ flowCount, agentCount }) },
  );
}

export { DeletePlatformConnectionDialog };

type DeletePlatformConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
};
