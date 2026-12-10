import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  CheckIcon,
  Trash,
  Globe,
  Search,
  Activity,
  Clock,
  FolderOpen,
  Puzzle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  StatusDot,
  adminPageResources,
} from '@/app/components/admin';
import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { NewConnectionDialog } from '@/app/connections/new-connection-dialog';
import { ReconnectButtonDialog } from '@/app/connections/reconnect-button-dialog';
import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { CopyTextTooltip } from '@/components/custom/clipboard/copy-text-tooltip';
import {
  BulkAction,
  CURSOR_QUERY_PARAM,
  DataTableFilters,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { FormattedDate } from '@/components/custom/formatted-date';
import { DefaultTag } from '@/components/custom/global-connection-utils';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import {
  EditGlobalConnectionDialog,
  globalConnectionsMutations,
  globalConnectionsQueries,
} from '@/features/connections';
import { PieceIconWithPieceName } from '@/features/pieces';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import {
  bulkDeleteFailureToast,
  sharedFailureReason,
} from '@/lib/bulk-delete-failure-toast';
import { formatUtils } from '@/lib/format-utils';
import { successToast } from '@/lib/success-toast';

import { sampleData } from '../../sample-data';

const STATUS_QUERY_PARAM = 'status';
const filters: DataTableFilters<keyof AppConnectionWithoutSensitiveData>[] = [
  {
    type: 'input',
    title: t('Search'),
    accessorKey: 'displayName',
    icon: Search,
  },
  {
    type: 'select',
    title: t('Status'),
    accessorKey: STATUS_QUERY_PARAM,
    options: Object.values(AppConnectionStatus).map((status) => {
      return {
        label: formatUtils.convertEnumToReadable(status),
        value: status,
      };
    }),
    icon: CheckIcon,
  },
];

const GlobalConnectionsTable = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const [refresh, setRefresh] = useState(0);
  const [selectedRows, setSelectedRows] = useState<
    Array<AppConnectionWithoutSensitiveData>
  >([]);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const { checkAccess } = useAuthorization();
  const location = useLocation();

  const columns: ColumnDef<
    RowDataWithActions<AppConnectionWithoutSensitiveData>,
    unknown
  >[] = [
    {
      accessorKey: 'displayName',
      size: 260,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Name')}
          icon={Puzzle}
        />
      ),
      cell: ({ row }) => {
        return (
          <CopyTextTooltip
            title={t('External ID')}
            text={row.original.externalId || ''}
            controlId={AdminControl.CONNECTIONS_EXTERNAL_ID_COPY}
          >
            <div className="flex items-center gap-2 w-fit">
              <PieceIconWithPieceName
                pieceName={row.original.pieceName}
                showTooltip={false}
                size="sm"
              />
              <span>{row.original.displayName}</span>
            </div>
          </CopyTextTooltip>
        );
      },
    },
    {
      accessorKey: 'status',
      size: 120,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Status')}
          icon={Activity}
        />
      ),
      cell: ({ row }) => (
        <StatusDot status={row.original.status}>
          {formatUtils.convertEnumToReadable(row.original.status)}
        </StatusDot>
      ),
    },
    {
      accessorKey: 'updated',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Connected At')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => {
        return (
          <FormattedDate
            date={new Date(row.original.updated)}
            className="text-left"
          />
        );
      },
    },
    {
      accessorKey: 'projectsCount',
      size: 100,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Projects')}
          icon={FolderOpen}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">{row.original.projectIds.length}</div>
        );
      },
    },
    {
      id: 'actions',
      cell: ({ row }) => {
        return (
          <div className="flex items-center gap-2 justify-end">
            {row.original.preSelectForNewProjects && <DefaultTag />}
            <EditGlobalConnectionDialog
              connectionId={row.original.id}
              currentName={row.original.displayName}
              projectIds={row.original.projectIds}
              preSelectForNewProjects={
                row.original.preSelectForNewProjects ?? false
              }
              userHasPermissionToEdit={true}
              onEdit={() => {
                refetchGlobalConnections();
              }}
            />
            <ReconnectButtonDialog
              connection={row.original}
              onConnectionCreated={() => {
                refetchGlobalConnections();
              }}
              hasPermission={true}
            />
          </div>
        );
      },
    },
  ];

  const searchParams = new URLSearchParams(location.search);
  const {
    data: globalConnections,
    isLoading: isLoadingGlobalConnections,
    isLoadingError: isGlobalConnectionsError,
    refetch: refetchGlobalConnections,
  } = globalConnectionsQueries.useGlobalConnections({
    request: {
      displayName: searchParams.get('displayName') ?? undefined,
      cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
      limit: searchParams.get(LIMIT_QUERY_PARAM)
        ? parseInt(searchParams.get(LIMIT_QUERY_PARAM)!)
        : 10,
      status:
        (searchParams.getAll(STATUS_QUERY_PARAM) as
          | AppConnectionStatus[]
          | undefined) ?? [],
    },
    extraKeys: [location.search],
    staleTime: 0,
    gcTime: 0,
  });
  const isSample = !platform.plan.globalConnectionsEnabled;
  const samplePage = useMemo(() => sampleData.globalConnectionsPage(), []);

  const userHasPermissionToWriteAppConnection = checkAccess(
    Permission.WRITE_APP_CONNECTION,
  );

  const bulkDeleteGlobalConnections =
    globalConnectionsMutations.useBulkDeleteGlobalConnections(
      refetchGlobalConnections,
    );

  const bulkActions: BulkAction<AppConnectionWithoutSensitiveData>[] = useMemo(
    () => [
      {
        render: (
          _selectedRows: RowDataWithActions<AppConnectionWithoutSensitiveData>[],
          resetSelection: (keepIds?: string[]) => void,
        ) => {
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <DeleteConnectionsDialog
                connections={selectedRows}
                title={t('Delete Connections')}
                message={t(
                  'The selected connections will be permanently deleted.',
                )}
                open={showDeleteDialog}
                onOpenChange={setShowDeleteDialog}
                controlId={AdminControl.CONNECTIONS_CONNECTION_DELETE_CONFIRM}
                showToast={false}
                errorTitle={t("Couldn't delete connections")}
                mutationFn={async () => {
                  const result = await bulkDeleteGlobalConnections.mutateAsync(
                    selectedRows,
                  );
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
                    disabled={!userHasPermissionToWriteAppConnection}
                    {...adminControl(
                      AdminControl.CONNECTIONS_CONNECTION_DELETE_OPEN,
                    )}
                  >
                    <Trash className="mr-1 w-4" />
                    {t('Delete')}
                  </Button>
                )}
              </DeleteConnectionsDialog>
            </div>
          );
        },
      },
    ],
    [bulkDeleteGlobalConnections, selectedRows, showDeleteDialog],
  );

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Global Connections')}
        description={t('Manage platform-wide connections to external systems.')}
        resources={adminPageResources.globalConnections}
      >
        <NewConnectionDialog
          isGlobalConnection={true}
          onConnectionCreated={() => {
            setRefresh(refresh + 1);
            refetchGlobalConnections();
          }}
        >
          <AnimatedIconButton
            icon={PlusIcon}
            iconSize={16}
            {...adminControl(AdminControl.CONNECTIONS_CONNECTION_OPEN)}
          >
            {t('New Connection')}
          </AnimatedIconButton>
        </NewConnectionDialog>
      </AdminPageHeader>
      <AdminDataTable
        emptyStateTextTitle={t('No global connections found')}
        emptyStateTextDescription={t(
          'Create a global connection that can be shared to multiple projects',
        )}
        emptyStateIcon={<Globe />}
        columns={columns}
        page={isSample ? samplePage : globalConnections}
        isLoading={isSample ? false : isLoadingGlobalConnections}
        isError={isGlobalConnectionsError}
        errorStateEntity={t('connections')}
        onRetry={refetchGlobalConnections}
        filters={filters}
        selectColumn={true}
        getRowId={(row) => row.id}
        onSelectedRowsChange={setSelectedRows}
        bulkActions={bulkActions}
      />
    </AdminPage>
  );
};

export { GlobalConnectionsTable };
