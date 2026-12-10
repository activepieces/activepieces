import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  MAX_PLATFORM_APP_CONNECTION_OWNERS,
  PlatformAppConnectionsListItem,
  ProjectWithLimits,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Activity,
  ArrowUpRight,
  CheckIcon,
  Clock,
  Folder,
  Puzzle,
  Shield,
  Trash,
  Unplug,
  User,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import { Link } from 'react-router-dom';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  StatusDot,
} from '@/app/components/admin';
import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { NewConnectionDialog } from '@/app/connections/new-connection-dialog';
import { ReconnectButtonDialog } from '@/app/connections/reconnect-button-dialog';
import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { CopyTextTooltip } from '@/components/custom/clipboard/copy-text-tooltip';
import {
  BulkAction,
  DataTableFilters,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LockedGem, useLockedFeature } from '@/features/billing';
import { globalConnectionsMutations } from '@/features/connections';
import { PieceIconWithPieceName, piecesHooks } from '@/features/pieces';
import { platformAppConnectionsQueries } from '@/features/platform-admin/hooks/platform-app-connections-hooks';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import {
  bulkDeleteFailureToast,
  sharedFailureReason,
} from '@/lib/bulk-delete-failure-toast';
import { successToast } from '@/lib/success-toast';
import { cn } from '@/lib/utils';

import { EditConnectionSharingDialog } from './connection-sharing';

export default function PlatformConnectionsPage() {
  const {
    data: connections,
    isLoading,
    isLoadingError: isError,
    refetch,
  } = platformAppConnectionsQueries.useList();
  const { data: owners } = platformAppConnectionsQueries.useOwners();
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const { pieces } = piecesHooks.usePieces({});
  const { platform } = platformHooks.useCurrentPlatform();
  const [selectedRows, setSelectedRows] = useState<
    AppConnectionWithoutSensitiveData[]
  >([]);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const createLock = useLockedFeature({
    unlocked: platform.plan.globalConnectionsEnabled,
    featureKey: 'GLOBAL_CONNECTIONS',
  });
  const bulkDelete =
    globalConnectionsMutations.useBulkDeleteGlobalConnections(refetch);
  const liveProjects = projects ?? [];

  const filters: DataTableFilters<
    keyof PlatformAppConnectionsListItem | 'ownerIds'
  >[] = [
    {
      type: 'input',
      title: t('Name'),
      accessorKey: 'displayName',
      icon: Unplug,
    },
    {
      type: 'select',
      title: t('Status'),
      accessorKey: 'status',
      icon: CheckIcon,
      options: Object.values(AppConnectionStatus).map((status) => ({
        label: connectionStatusLabel(status),
        value: status,
      })),
    },
    {
      type: 'select',
      title: t('App'),
      accessorKey: 'pieceName',
      icon: Puzzle,
      options: (pieces ?? []).map((piece) => ({
        label: piece.displayName,
        value: piece.name,
      })),
    },
    {
      type: 'select',
      title: t('Project'),
      accessorKey: 'projectIds',
      icon: Folder,
      options: (projects ?? []).map((project) => ({
        label: getProjectName(project),
        value: project.id,
      })),
    },
    {
      type: 'select',
      title: t('Owner'),
      accessorKey: 'ownerIds',
      icon: User,
      options: (owners?.data ?? []).map((owner) => ({
        label: owner.email,
        value: owner.id,
      })),
    },
  ];

  const columns: ColumnDef<
    RowDataWithActions<PlatformAppConnectionsListItem>
  >[] = [
    {
      accessorKey: 'displayName',
      size: 280,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Name')}
          icon={Unplug}
        />
      ),
      cell: ({ row }) => (
        <CopyTextTooltip
          title={t('External ID')}
          text={row.original.externalId || ''}
          controlId={AdminControl.CONNECTIONS_EXTERNAL_ID_COPY}
        >
          <div className="flex items-center gap-2 w-fit min-w-0">
            <PieceIconWithPieceName
              pieceName={row.original.pieceName}
              showTooltip={false}
              size="sm"
            />
            <div className="flex min-w-0 flex-col">
              <TextWithTooltip tooltipMessage={row.original.displayName}>
                <span className="truncate max-w-[240px] 2xl:max-w-[360px]">
                  {row.original.displayName}
                </span>
              </TextWithTooltip>
              <span className="flex flex-wrap items-center gap-x-3 text-xs text-gray-11 md:hidden">
                <StatusDot status={row.original.status}>
                  {connectionStatusLabel(row.original.status)}
                </StatusDot>
                <ScopeCell connection={row.original} projects={liveProjects} />
              </span>
            </div>
          </div>
        </CopyTextTooltip>
      ),
    },
    {
      accessorKey: 'status',
      size: 190,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Status')}
          icon={Activity}
        />
      ),
      cell: ({ row }) => (
        <StatusDot status={row.original.status}>
          {connectionStatusLabel(row.original.status)}
        </StatusDot>
      ),
    },
    {
      accessorKey: 'scope',
      size: 180,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Scope')}
          icon={Shield}
        />
      ),
      cell: ({ row }) => (
        <ScopeCell connection={row.original} projects={liveProjects} />
      ),
    },
    {
      accessorKey: 'owner',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Owner')} icon={User} />
      ),
      cell: ({ row }) => {
        const owner = row.original.owner;
        if (!owner) {
          return <span className="text-gray-11">{t('N/A')}</span>;
        }
        const fullName = [owner.firstName, owner.lastName]
          .filter(Boolean)
          .join(' ');
        const label = fullName || owner.email;
        return (
          <TextWithTooltip tooltipMessage={owner.email}>
            <span className="truncate max-w-[180px]">{label}</span>
          </TextWithTooltip>
        );
      },
    },
    {
      accessorKey: 'updated',
      size: 140,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Updated')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => (
        <FormattedDate date={new Date(row.original.updated)} />
      ),
    },
    {
      id: 'actions',
      size: 150,
      cell: ({ row }) => (
        <RowActions
          connection={row.original}
          projects={liveProjects}
          onChanged={refetch}
        />
      ),
    },
  ];

  const bulkActions: BulkAction<PlatformAppConnectionsListItem>[] = useMemo(
    () => [
      {
        render: (_rows, resetSelection) => (
          <div onClick={(event) => event.stopPropagation()}>
            <DeleteConnectionsDialog
              connections={selectedRows}
              title={t(
                '{count, plural, =1 {Delete 1 connection?} other {Delete # connections?}}',
                { count: selectedRows.length },
              )}
              message={t(
                'The selected connections will be deleted. Flows that use them will fail.',
              )}
              open={showDeleteDialog}
              onOpenChange={setShowDeleteDialog}
              controlId={AdminControl.CONNECTIONS_CONNECTION_DELETE_CONFIRM}
              showToast={false}
              errorTitle={t("Couldn't delete connections")}
              mutationFn={async () => {
                const result = await bulkDelete.mutateAsync(selectedRows);
                if (result.done.length === 0 && result.failed.length > 0) {
                  const reason = sharedFailureReason(result.failed);
                  throw reason ? new Error(reason) : result.failed[0].error;
                }
                resetSelection(result.failed.map(({ item }) => item.id));
                if (result.failed.length === 0) {
                  successToast.show({
                    success: {
                      verb: 'deleted',
                      name:
                        result.done.length > 1
                          ? t('Connections')
                          : result.done[0].item.displayName,
                    },
                    variables: undefined,
                    data: undefined,
                  });
                  return;
                }
                bulkDeleteFailureToast({
                  title: (
                    <Trans
                      i18nKey="<b>{failed} of {total} connections</b> couldn't be deleted"
                      values={{
                        failed: result.failed.length,
                        total: result.done.length + result.failed.length,
                      }}
                      components={{ b: <span className="font-semibold" /> }}
                    />
                  ),
                  failed: result.failed,
                });
              }}
            >
              {selectedRows.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger-11 hover:text-danger-11"
                  {...adminControl(
                    AdminControl.CONNECTIONS_CONNECTION_DELETE_OPEN,
                  )}
                >
                  <Trash className="size-4" />
                  {t('Delete')}
                </Button>
              )}
            </DeleteConnectionsDialog>
          </div>
        ),
      },
    ],
    [bulkDelete, selectedRows, showDeleteDialog],
  );

  const createButton = (
    <AnimatedIconButton
      icon={PlusIcon}
      iconSize={16}
      onClick={createLock.locked ? createLock.showLockedDialog : undefined}
      {...adminControl(AdminControl.CONNECTIONS_CONNECTION_OPEN)}
    >
      {createLock.locked && <LockedGem />}
      {t('Create connection')}
    </AnimatedIconButton>
  );

  return (
    <AdminPage>
      <AdminPageHeader>
        {createLock.locked ? (
          createButton
        ) : (
          <NewConnectionDialog
            isGlobalConnection={true}
            onConnectionCreated={() => refetch()}
          >
            {createButton}
          </NewConnectionDialog>
        )}
      </AdminPageHeader>
      <div
        className={cn(
          'flex flex-col gap-2',
          'max-md:[&_tr>*:nth-child(n+3):not(:last-child)]:hidden',
        )}
      >
        {owners?.truncated && (
          <p className="text-xs text-gray-11">
            {t('Owner filter is limited to the first {count} owners', {
              count: MAX_PLATFORM_APP_CONNECTION_OWNERS,
            })}
          </p>
        )}
        <AdminDataTable
          emptyStateTextTitle={t('No connections yet')}
          emptyStateTextDescription={t(
            'Connections made in any project show up here.',
          )}
          emptyStateIcon={<Unplug />}
          columns={columns}
          page={connections}
          isLoading={isLoading}
          isError={isError}
          errorStateEntity={t('connections')}
          onRetry={refetch}
          filters={filters}
          selectColumn={true}
          getRowId={(row) => row.id}
          isRowSelectionDisabled={(row) =>
            row.scope !== AppConnectionScope.PLATFORM
          }
          onSelectedRowsChange={setSelectedRows}
          bulkActions={bulkActions}
        />
      </div>
    </AdminPage>
  );
}

function connectionStatusLabel(status: AppConnectionStatus): string {
  switch (status) {
    case AppConnectionStatus.ACTIVE:
      return t('Connected');
    case AppConnectionStatus.ERROR:
      return t('Needs reconnecting');
    case AppConnectionStatus.MISSING:
      return t('Not connected');
  }
}

function ScopeCell({
  connection,
  projects,
}: {
  connection: PlatformAppConnectionsListItem;
  projects: LiveProject[];
}) {
  if (connection.scope !== AppConnectionScope.PLATFORM) {
    const project = connection.projects[0];
    if (!project) {
      return <span className="text-gray-11">—</span>;
    }
    const name = getProjectName(project);
    return (
      <TextWithTooltip tooltipMessage={name}>
        <span className="truncate max-w-[200px]">{name}</span>
      </TextWithTooltip>
    );
  }
  const count = connection.projectIds.length;
  const reachesAllProjects =
    projects.length > 0 &&
    projects.every((project) => connection.projectIds.includes(project.id));
  const label =
    count === 0
      ? t('No projects')
      : reachesAllProjects
      ? t('All projects')
      : t('{count, plural, =1 {1 project} other {# projects}}', { count });
  const names = connection.projects.map((project) => getProjectName(project));
  return (
    <span className="flex min-w-0 flex-col">
      {names.length === 0 ? (
        <span>{label}</span>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="w-fit cursor-default text-left underline decoration-dashed decoration-gray-8 underline-offset-2"
            >
              {label}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <ul className="flex max-w-[260px] flex-col gap-1">
              {names.map((name) => (
                <li key={name} className="truncate">
                  {name}
                </li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      )}
      {connection.preSelectForNewProjects && (
        <span className="text-xs text-gray-11">
          {t('Added to new projects')}
        </span>
      )}
    </span>
  );
}

function RowActions({
  connection,
  projects,
  onChanged,
}: {
  connection: PlatformAppConnectionsListItem;
  projects: LiveProject[];
  onChanged: () => void;
}) {
  if (connection.scope === AppConnectionScope.PLATFORM) {
    return (
      <div className="flex items-center justify-end gap-1">
        <EditConnectionSharingDialog
          connectionId={connection.id}
          currentName={connection.displayName}
          projectIds={connection.projectIds}
          preSelectForNewProjects={connection.preSelectForNewProjects ?? false}
          projects={projects}
          onEdit={onChanged}
        />
        <ReconnectButtonDialog
          connection={connection}
          onConnectionCreated={onChanged}
          hasPermission={true}
        />
      </div>
    );
  }
  const project = connection.projects[0];
  if (!project) {
    return null;
  }
  return (
    <div className="flex justify-end">
      <Button variant="ghost" size="sm" asChild>
        <Link to={`/projects/${project.id}/connections`}>
          <span className="max-md:sr-only">{t('Open in project')}</span>
          <ArrowUpRight className="size-3.5" />
        </Link>
      </Button>
    </div>
  );
}

type LiveProject = Pick<ProjectWithLimits, 'id' | 'type' | 'displayName'>;
