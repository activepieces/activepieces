import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  PlatformRole,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Cable,
  CheckIcon,
  Puzzle,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { NewConnectionDialog } from '@/app/connections/new-connection-dialog';
import {
  BulkAction,
  CURSOR_QUERY_PARAM,
  DataTable,
  DataTableFilters,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { FormattedDate } from '@/components/custom/formatted-date';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { assistantActions } from '@/features/assistant/assistant-actions';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import {
  appConnectionsApi,
  appConnectionsHooks,
  appConnectionsQueries,
  appConnectionUtils,
  ConnectionStatus,
} from '@/features/connections';
import { piecesHooks } from '@/features/pieces';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { ownerColumnHooks } from '@/hooks/owner-column-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import {
  ConnectionAccess,
  ConnectionRowMenu,
  getEditReason,
  useConnectionActions,
} from './connection-actions';
import {
  ConnectionFixButton,
  ConnectionNameCell,
  OwnerCell,
  ownerFilterLast,
  ScopeCell,
  UsedByCell,
} from './connection-cells';
import { ConnectionsPageTop } from './connections-view';

function AppConnectionsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const projectId = authenticationSession.getProjectId()!;
  const { checkAccess } = useAuthorization();
  const { platform } = platformHooks.useCurrentPlatform();
  const isPlatformAdmin =
    userHooks.getCurrentUserPlatformRole() === PlatformRole.ADMIN;
  const { showReplace, hasPermissionToReplace } =
    appConnectionsHooks.useReplaceConnectionAccess();
  const canWrite = checkAccess(Permission.WRITE_APP_CONNECTION);
  const access: ConnectionAccess = {
    canWrite,
    canReplace: hasPermissionToReplace,
    showReplace,
    isPlatformAdmin,
  };
  const showScope = platform.plan.globalConnectionsEnabled;
  const { isEmbedded } = useEmbedding().embedState;
  const assistantAvailable = useAssistantAvailable();

  const [selectedRows, setSelectedRows] = useState<
    AppConnectionWithoutSensitiveData[]
  >([]);
  const [showBulkDelete, setShowBulkDelete] = useState(false);

  const { pieces } = piecesHooks.usePieces({});
  const appNames = useMemo(
    () =>
      new Map((pieces ?? []).map((piece) => [piece.name, piece.displayName])),
    [pieces],
  );

  const searchParams = new URLSearchParams(location.search);
  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limit = Number(searchParams.get(LIMIT_QUERY_PARAM) ?? 10);
  const status = searchParams.getAll('status') as AppConnectionStatus[];
  const pieceNames = searchParams.getAll('pieceName');
  const displayName = searchParams.get('displayName') ?? undefined;
  const ownerEmails = searchParams.getAll('owner');
  const hasFilters =
    status.length > 0 ||
    pieceNames.length > 0 ||
    !!displayName ||
    ownerEmails.length > 0;

  const {
    data: connections,
    isLoading,
    isError,
    refetch,
  } = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      cursor,
      limit,
      status,
      pieceName: pieceNames.length > 0 ? pieceNames : undefined,
      displayName,
    },
    extraKeys: [location.search, projectId],
  });

  const page = useMemo(() => {
    if (!connections) {
      return undefined;
    }
    const appName = (connection: AppConnectionWithoutSensitiveData) =>
      appNames.get(connection.pieceName) ?? connection.pieceName;
    const owners = new URLSearchParams(location.search).getAll('owner');
    const data = connections.data
      .filter(
        (connection) =>
          owners.length === 0 ||
          (connection.owner && owners.includes(connection.owner.email)),
      )
      .sort(
        (a, b) =>
          appName(a).localeCompare(appName(b)) ||
          a.displayName.localeCompare(b.displayName),
      );
    return { ...connections, data };
  }, [connections, appNames, location.search]);

  const externalIds = (page?.data ?? []).map(
    (connection) => connection.externalId,
  );
  const usage = appConnectionsQueries.useFlowsUsingConnectionsInProject({
    projectId,
    externalIds,
  });

  const { setAction, requestReconnect, dialogs } = useConnectionActions({
    access,
    projectId,
    onChanged: () => {
      refetch();
      usage.refetch();
    },
  });

  const { data: owners } = appConnectionsQueries.useConnectionsOwners();
  const filters: DataTableFilters<keyof AppConnectionWithoutSensitiveData>[] =
    ownerColumnHooks
      .useOwnerColumnFilter<AppConnectionWithoutSensitiveData>(
        [
          {
            type: 'input',
            title: t('Name'),
            accessorKey: 'displayName',
            icon: Search,
          },
          {
            type: 'select',
            title: t('Apps'),
            accessorKey: 'pieceName',
            icon: Puzzle,
            options: (pieces ?? [])
              .filter((piece) => piece.auth)
              .map((piece) => ({
                label: piece.displayName,
                value: piece.name,
              })),
          },
          {
            type: 'select',
            title: t('Status'),
            accessorKey: 'status',
            icon: CheckIcon,
            options: Object.values(AppConnectionStatus).map((value) => ({
              label: appConnectionUtils.getStatusLabel(value),
              value,
            })),
          },
        ],
        3,
        owners,
      )
      .sort(ownerFilterLast);

  const usedBy = (connection: AppConnectionWithoutSensitiveData) => (
    <UsedByCell
      connection={connection}
      flows={usage.data?.[connection.externalId] ?? []}
      isLoading={usage.isLoading}
      isError={usage.isError}
    />
  );
  const fixButton = (connection: AppConnectionWithoutSensitiveData) => (
    <ConnectionFixButton
      connection={connection}
      disabledReason={getEditReason({ connection, access })}
      onFix={() => requestReconnect(connection)}
    />
  );

  const columns: ColumnDef<
    RowDataWithActions<AppConnectionWithoutSensitiveData>,
    unknown
  >[] = [
    {
      accessorKey: 'displayName',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} />
      ),
      cell: ({ row }) => (
        <ConnectionNameCell
          connection={row.original}
          meta={
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ConnectionStatus status={row.original.status} />
                {fixButton(row.original)}
              </div>
              <div className="flex items-center gap-2">
                {showScope && (
                  <ScopeCell
                    connection={row.original}
                    isPlatformAdmin={isPlatformAdmin}
                  />
                )}
                {usedBy(row.original)}
              </div>
            </>
          }
        />
      ),
    },
    {
      accessorKey: 'pieceName',
      size: 120,
      meta: { hideBelow: '5xl' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('App')} />
      ),
      cell: ({ row }) => (
        <span className="block truncate">
          {appNames.get(row.original.pieceName) ?? ''}
        </span>
      ),
    },
    ...(showScope
      ? [
          {
            accessorKey: 'scope',
            size: 116,
            meta: { hideBelow: '5xl' },
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('Scope')} />
            ),
            cell: ({ row }) => (
              <ScopeCell
                connection={row.original}
                isPlatformAdmin={isPlatformAdmin}
              />
            ),
          } satisfies ColumnDef<
            RowDataWithActions<AppConnectionWithoutSensitiveData>,
            unknown
          >,
        ]
      : []),
    {
      accessorKey: 'status',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Status')} />
      ),
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ConnectionStatus status={row.original.status} />
          {fixButton(row.original)}
        </div>
      ),
    },
    {
      accessorKey: 'flowIds',
      size: 100,
      meta: { hideBelow: '3xl' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Used by')} />
      ),
      cell: ({ row }) => usedBy(row.original),
    },
    ...(isEmbedded
      ? []
      : [
          {
            accessorKey: 'ownerId',
            size: 130,
            meta: { hideBelow: '6xl' },
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('Owner')} />
            ),
            cell: ({ row }) => <OwnerCell ownerId={row.original.ownerId} />,
          } satisfies ColumnDef<
            RowDataWithActions<AppConnectionWithoutSensitiveData>,
            unknown
          >,
        ]),
    {
      accessorKey: 'updated',
      size: 104,
      meta: { hideBelow: '4xl' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Updated')} />
      ),
      cell: ({ row }) => (
        <FormattedDate
          date={new Date(row.original.updated)}
          className="tabular-nums text-gray-11"
        />
      ),
    },
    {
      id: 'actions',
      size: 48,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <ConnectionRowMenu
            connection={row.original}
            access={access}
            onAction={setAction}
            onReconnect={requestReconnect}
          />
        </div>
      ),
    },
  ];

  const deletableRows = selectedRows.filter(
    (row) => row.scope === AppConnectionScope.PROJECT,
  );
  const skippedCount = selectedRows.length - deletableRows.length;
  const bulkDeleteReason = !canWrite
    ? t('Permission needed')
    : deletableRows.length === 0
    ? t('Shared connections can only be deleted by an admin')
    : undefined;
  const askAssistantAction: BulkAction<AppConnectionWithoutSensitiveData> = {
    render: (rows) => (
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          assistantActions.askAbout({
            context: {
              kind: 'connections',
              label: t(
                '{count, plural, =1 {1 selected connection} other {# selected connections}}',
                { count: rows.length },
              ),
              items: rows.map((row) => ({
                id: row.id,
                name: row.displayName,
                type: row.pieceName,
              })),
            },
          })
        }
      >
        <Sparkles />
        {t('Ask Assistant')}
      </Button>
    ),
  };
  const bulkActions: BulkAction<AppConnectionWithoutSensitiveData>[] = [
    ...(assistantAvailable ? [askAssistantAction] : []),
    {
      render: (_, resetSelection) => (
        <Tooltip>
          <TooltipTrigger asChild disabled={!bulkDeleteReason}>
            <span className="inline-flex">
              <DeleteConnectionsDialog
                connections={deletableRows}
                projectId={projectId}
                title={t('deleteConnectionsTitle', {
                  count: deletableRows.length,
                })}
                message={
                  skippedCount > 0
                    ? isPlatformAdmin
                      ? t('deleteConnectionsSkipped', { count: skippedCount })
                      : t('deleteConnectionsSkippedEditor', {
                          count: skippedCount,
                        })
                    : t('This deletes the saved sign-ins. It cannot be undone.')
                }
                buttonText={t('deleteConnectionsButton', {
                  count: deletableRows.length,
                })}
                mutationFn={async () => {
                  await Promise.all(
                    deletableRows.map((row) =>
                      appConnectionsApi.delete(row.id),
                    ),
                  );
                  refetch();
                  usage.refetch();
                  resetSelection();
                  setSelectedRows([]);
                }}
                open={showBulkDelete}
                onOpenChange={setShowBulkDelete}
              >
                <Button
                  variant="outline"
                  size="sm"
                  className="text-danger-11 hover:text-danger-11"
                  disabled={!!bulkDeleteReason}
                  onClick={() => setShowBulkDelete(true)}
                >
                  <Trash2 className="size-4" />
                  {t('deleteConnectionsButton', {
                    count: deletableRows.length,
                  })}
                </Button>
              </DeleteConnectionsDialog>
            </span>
          </TooltipTrigger>
          {bulkDeleteReason && (
            <TooltipContent side="top">{bulkDeleteReason}</TooltipContent>
          )}
        </Tooltip>
      ),
    },
  ];

  const createButton = (
    <PermissionNeededTooltip hasPermission={canWrite}>
      <NewConnectionDialog
        isGlobalConnection={false}
        onConnectionCreated={() => {
          refetch();
          usage.refetch();
        }}
      >
        <Button disabled={!canWrite}>{t('Create connection')}</Button>
      </NewConnectionDialog>
    </PermissionNeededTooltip>
  );

  return (
    <div className="flex w-full flex-col">
      <ConnectionsPageTop
        view="connections"
        actions={createButton}
        note={canWrite ? undefined : <ViewOnlyNote />}
      />
      <div
        className={cn(
          canWrite
            ? 'max-md:[&_tr>*:nth-child(n+3):not(:last-child)]:hidden'
            : 'max-md:[&_tr>*:nth-child(n+2):not(:last-child)]:hidden',
        )}
      >
        <DataTable
          emptyStateTextTitle={
            hasFilters
              ? t('No connections match these filters')
              : t('No connections yet')
          }
          emptyStateTextDescription={
            hasFilters
              ? ''
              : t('Create a connection to use an app in your flows.')
          }
          emptyStateIcon={<Cable className="size-5 text-gray-11" />}
          emptyStateAction={
            hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(location.pathname)}
              >
                {t('Clear filters')}
              </Button>
            ) : undefined
          }
          columns={columns}
          page={page}
          isLoading={isLoading}
          isError={isError}
          errorStateEntity={t('connections')}
          onRetry={refetch}
          filters={filters}
          selectColumn={canWrite}
          onSelectedRowsChange={setSelectedRows}
          bulkActions={canWrite ? bulkActions : []}
          getRowId={(row) => row.id}
        />
      </div>
      {dialogs}
    </div>
  );
}

export { AppConnectionsPage };
