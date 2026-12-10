import {
  AppConnectionWithoutSensitiveData,
  FlowStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { BotIcon, WorkflowIcon } from 'lucide-react';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { DeleteConnectionWarning } from '@/components/custom/global-connection-utils';
import { appConnectionsQueries } from '@/features/connections';
import { AdminControl } from '@/lib/admin-control';

function DeleteConnectionsDialog({
  connections,
  title,
  message,
  mutationFn,
  open,
  onOpenChange,
  controlId,
  showToast = true,
  errorTitle,
  children,
  projectId,
  buttonText,
}: DeleteConnectionsDialogProps) {
  const {
    data: usage,
    isLoading,
    isError,
  } = appConnectionsQueries.useFlowsAndAgentsUsingConnections({
    connections,
    enabled: open,
    projectId,
  });
  const flows = usage?.flows ?? [];
  const agents = usage?.agents ?? [];
  const stillUsed = flows.length > 0 || agents.length > 0;
  const onCount = flows.filter(
    (flow) => flow.status === FlowStatus.ENABLED,
  ).length;
  const restCount = flows.length + agents.length - onCount;
  const breaksFlowsThatAreOn = onCount > 0;
  // Type the name when the dialog lists flows or agents that will break.
  const confirmText = !stillUsed
    ? undefined
    : connections.length === 1
    ? connections[0].displayName
    : t('delete');

  return (
    <ConfirmationDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      message={message}
      warning={
        isError ? (
          <DeleteConnectionWarning />
        ) : stillUsed ? (
          <div className="flex w-0 min-w-full flex-col gap-2">
            <span>
              {breaksFlowsThatAreOn
                ? [
                    t('deleteUsageOn', { count: onCount }),
                    restCount > 0 && t('deleteUsageMore', { count: restCount }),
                  ]
                    .filter(Boolean)
                    .join(' ')
                : t('deleteUsageOff', { count: restCount })}
            </span>
            <div className="max-h-[200px] min-w-0 overflow-y-auto">
              <ul className="flex flex-col gap-1">
                {flows.map((flow) => (
                  <li key={flow.id} className="flex min-w-0 items-center gap-2">
                    <WorkflowIcon className="size-4 shrink-0" />
                    <span className="truncate">
                      {flow.version.displayName || t('Untitled')}
                    </span>
                    {flow.status === FlowStatus.ENABLED && (
                      <span className="shrink-0 text-xs font-medium">
                        {t('On')}
                      </span>
                    )}
                  </li>
                ))}
                {agents.map((agent) => (
                  <li
                    key={agent.id}
                    className="flex min-w-0 items-center gap-2"
                  >
                    <BotIcon className="size-4 shrink-0" />
                    <span className="truncate">{agent.displayName}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : undefined
      }
      mutationFn={mutationFn}
      entityName={
        connections.length > 1
          ? t('Connections')
          : connections[0]?.displayName ?? t('Connection')
      }
      buttonText={buttonText ?? t('Delete')}
      pendingText={t('Deleting…')}
      confirmDisabled={isLoading || isError}
      confirmText={confirmText}
      controlId={controlId}
      {...(showToast
        ? ({ showToast: true, successVerb: 'deleted' } as const)
        : ({ showToast: false } as const))}
      errorTitle={errorTitle}
    >
      {children}
    </ConfirmationDeleteDialog>
  );
}

export { DeleteConnectionsDialog };

type DeleteConnectionsDialogProps = {
  connections: AppConnectionWithoutSensitiveData[];
  title: string;
  message: string;
  mutationFn: () => Promise<void>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  controlId?: AdminControl;
  showToast?: boolean;
  errorTitle?: string;
  children?: React.ReactNode;
  projectId?: string;
  buttonText?: string;
};
