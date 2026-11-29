import {
  AppConnectionStatus,
  PlatformAppConnectionsListItem,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { toast } from 'sonner';

import { adminLayout } from '@/app/components/admin';
import { GlobalConnectionAccessFields } from '@/app/connections/global-connection-access-fields';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { internalErrorToast } from '@/components/ui/sonner';
import { appConnectionsQueries } from '@/features/connections';
import { globalConnectionsApi } from '@/features/connections/api/global-connections';
import { PieceIconWithPieceName, piecesHooks } from '@/features/pieces';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { statusColors } from '@/lib/status-colors';
import { connectionHealthUtils } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { connectionLabels } from './connection-labels';

export function ConnectionSheet({
  connection,
  open,
  onOpenChange,
  canManage,
  onReconnect,
  onDelete,
  onSaved,
}: ConnectionSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(
          adminLayout.sheet.md,
          'flex flex-col gap-0 p-0 outline-none',
        )}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {connection && (
          <ConnectionSheetBody
            key={connection.id}
            connection={connection}
            open={open}
            canManage={canManage}
            onClose={() => onOpenChange(false)}
            onReconnect={onReconnect}
            onDelete={onDelete}
            onSaved={onSaved}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function ConnectionSheetBody({
  connection,
  open,
  canManage,
  onClose,
  onReconnect,
  onDelete,
  onSaved,
}: Omit<ConnectionSheetProps, 'connection' | 'onOpenChange'> & {
  connection: PlatformAppConnectionsListItem;
  onClose: () => void;
}) {
  const global = connectionLabels.isGlobal(connection);
  const { platform } = platformHooks.useCurrentPlatform();
  const { summary } = piecesHooks.usePieceSummary({
    name: connection.pieceName,
  });
  const pieceName = summary?.displayName ?? connection.pieceName;
  const { data: usage } =
    appConnectionsQueries.useFlowsAndAgentsUsingConnections({
      connections: [connection],
      enabled: open,
    });
  const flowCount = usage?.flows.length ?? 0;
  const agentCount = usage?.agents.length ?? 0;

  const [projectIds, setProjectIds] = useState<string[]>(connection.projectIds);
  const [preSelect, setPreSelect] = useState(
    connection.preSelectForNewProjects ?? false,
  );
  const [projectsError, setProjectsError] = useState(false);
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const removedProjects = (projects ?? []).filter(
    (project) =>
      connection.projectIds.includes(project.id) &&
      !projectIds.includes(project.id),
  );
  const dirty =
    preSelect !== (connection.preSelectForNewProjects ?? false) ||
    projectIds.length !== connection.projectIds.length ||
    projectIds.some((id) => !connection.projectIds.includes(id));

  const { mutate: save, isPending: isSaving } = useMutation({
    mutationFn: () =>
      globalConnectionsApi.update(connection.id, {
        displayName: connection.displayName,
        projectIds,
        preSelectForNewProjects: preSelect,
      }),
    onSuccess: () => {
      toast.success(t('Connection has been updated.'));
      onSaved();
      onClose();
    },
    onError: () => internalErrorToast(),
  });

  const ownerName = connectionLabels.ownerName(connection);

  return (
    <>
      <SheetHeader className="flex flex-row items-center gap-3 px-6 pt-6 pb-4">
        <PieceIconWithPieceName
          pieceName={connection.pieceName}
          size="lg"
          showTooltip={false}
        />
        <div className="flex min-w-0 flex-col gap-0.5 pr-8">
          <SheetTitle className="truncate text-lg">
            {connection.displayName}
          </SheetTitle>
          <SheetDescription>
            {global
              ? t('Global connection · {piece}', { piece: pieceName })
              : t('Project connection · {piece}', { piece: pieceName })}
          </SheetDescription>
        </div>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
        <StatusLine
          status={connection.status}
          flowCount={flowCount}
          action={
            canManage && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={onReconnect}
                {...adminControl(
                  AdminControl.CONNECTIONS_CONNECTION_RECONNECT_OPEN,
                )}
              >
                {t('Reconnect')}
              </Button>
            )
          }
        />

        {global && (
          <section className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-gray-12">
              {t('Available to')}
            </h3>
            <GlobalConnectionAccessFields
              projectIds={projectIds}
              preSelectForNewProjects={preSelect}
              disabled={!canManage}
              placeholder={t('Search projects')}
              onChange={(value) => {
                setProjectsError(false);
                setProjectIds(value.projectIds);
                setPreSelect(value.preSelectForNewProjects);
              }}
              error={
                projectsError && (
                  <p className="text-sm text-danger-11">
                    {t('Pick at least one project')}
                  </p>
                )
              }
              hint={
                removedProjects.length > 0 && (
                  <p className="text-xs text-gray-11">
                    {t(
                      '{count, plural, =1 {Flows in {project} using this connection will break.} other {Flows in # projects using this connection will break.}}',
                      {
                        count: removedProjects.length,
                        project: getProjectName(removedProjects[0]),
                      },
                    )}
                  </p>
                )
              }
            />
          </section>
        )}

        <section className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-gray-12">
            {t('Details')}
          </h3>
          <dl className="flex flex-col">
            {!global && (
              <DetailRow label={t('Project')}>
                {connection.projects[0]
                  ? getProjectName(connection.projects[0])
                  : t('N/A')}
              </DetailRow>
            )}
            <DetailRow label={t('Owner')}>{ownerName ?? t('N/A')}</DetailRow>
            <DetailRow label={t('Used in')}>
              {usage ? connectionLabels.usage({ flowCount, agentCount }) : '…'}
            </DetailRow>
            {platform.plan.embeddingEnabled && connection.externalId && (
              <DetailRow label={t('External ID')}>
                <span className="flex min-w-0 items-center gap-2">
                  <TextWithTooltip tooltipMessage={connection.externalId}>
                    <span className="truncate font-mono text-xs">
                      {connection.externalId}
                    </span>
                  </TextWithTooltip>
                  <CopyButton
                    value={connection.externalId}
                    variant="ghost"
                    className="size-7 shrink-0"
                    {...adminControl(AdminControl.CONNECTIONS_EXTERNAL_ID_COPY)}
                  />
                </span>
              </DetailRow>
            )}
            <DetailRow label={t('Created')}>
              <FormattedDate date={new Date(connection.created)} />
            </DetailRow>
            <DetailRow label={t('Updated')} last>
              <FormattedDate date={new Date(connection.updated)} />
            </DetailRow>
          </dl>
        </section>
      </div>

      {canManage && (
        <SheetFooter className="flex flex-row items-center justify-between border-t px-6 py-4">
          <Button
            variant="link"
            className="h-auto p-0 text-danger-11"
            onClick={onDelete}
            {...adminControl(AdminControl.CONNECTIONS_CONNECTION_DELETE_OPEN)}
          >
            {t('Delete connection')}
          </Button>
          {global && (
            <div className="flex items-center gap-2">
              <Button variant="outline" type="button" onClick={onClose}>
                {t('Cancel')}
              </Button>
              <Button
                loading={isSaving}
                disabled={!dirty}
                onClick={() => {
                  if (projectIds.length === 0) {
                    setProjectsError(true);
                    return;
                  }
                  save();
                }}
                {...adminControl(
                  AdminControl.CONNECTIONS_CONNECTION_EDIT_SUBMIT,
                )}
              >
                {t('Save')}
              </Button>
            </div>
          )}
        </SheetFooter>
      )}
    </>
  );
}

function StatusLine({
  status,
  flowCount,
  action,
}: {
  status: AppConnectionStatus;
  flowCount: number;
  action: ReactNode;
}) {
  const colors = statusColors.of(connectionHealthUtils.ofConnection(status));
  const Icon =
    status === AppConnectionStatus.ACTIVE ? CircleCheck : CircleAlert;
  const label =
    status === AppConnectionStatus.ERROR && flowCount > 0
      ? t(
          '{count, plural, =1 {Needs reconnecting. 1 flow using it will fail.} other {Needs reconnecting. # flows using it will fail.}}',
          { count: flowCount },
        )
      : connectionLabels.status(status);
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex min-w-0 items-center gap-2 text-sm text-gray-12">
        <Icon className={cn('size-4 shrink-0', colors.solid)} />
        {label}
      </span>
      {action}
    </div>
  );
}

function DetailRow({
  label,
  last = false,
  children,
}: {
  label: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-h-11 items-center gap-4 py-2 text-sm',
        !last && 'border-b',
      )}
    >
      <dt className="w-32 shrink-0 text-gray-11">{label}</dt>
      <dd className="flex min-w-0 flex-1 text-gray-12">{children}</dd>
    </div>
  );
}

type ConnectionSheetProps = {
  connection: PlatformAppConnectionsListItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  onReconnect: () => void;
  onDelete: () => void;
  onSaved: () => void;
};
