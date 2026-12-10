import {
  SECRET_MANAGER_PROVIDERS_METADATA,
  SecretManagerConnectionScope,
  SecretManagerConnectionWithStatus,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  KeyRound,
  Pencil,
  RefreshCcw,
  Trash,
  Globe,
  Activity,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  AdminRowMenu,
} from '@/app/components/admin';
import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { StatusBadge } from '@/components/custom/status-badge';
import { PlusIcon } from '@/components/icons/plus';
import { Badge } from '@/components/ui/badge';
import { PieceIcon } from '@/features/pieces';
import { secretManagersHooks } from '@/features/secret-managers';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { SecretManagerStatus } from '@/lib/statuses';

import { sampleData } from '../../sample-data';

import AddEditSecretManagerConnectionDialog from './connect-secret-manager-dialog';

const SecretManagersPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const {
    data: connections,
    isLoading: isLoadingConnections,
    isLoadingError: isConnectionsError,
    refetch: refetchConnections,
  } = secretManagersHooks.useListSecretManagerConnections({
    listForPlatform: true,
  });
  const { mutateAsync: deleteConnection } =
    secretManagersHooks.useDeleteSecretManagerConnection();

  const isLoading = isLoadingConnections;

  const isSample = !platform.plan.secretManagersEnabled;
  const rows = isSample ? sampleData.secretManagers() : connections;
  const page = rows
    ? {
        data: [...rows].sort(
          (a, b) =>
            a.created.localeCompare(b.created) || a.id.localeCompare(b.id),
        ),
        next: null,
        previous: null,
      }
    : undefined;

  const columns: ColumnDef<
    RowDataWithActions<SecretManagerConnectionWithStatus>,
    unknown
  >[] = useMemo(
    () => [
      {
        accessorKey: 'name',
        size: 240,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Name')}
            icon={KeyRound}
          />
        ),
        cell: ({ row }) => {
          const provider = SECRET_MANAGER_PROVIDERS_METADATA.find(
            (p) => p.id === row.original.providerId,
          );
          return (
            <div className="flex items-center gap-2 w-fit">
              <PieceIcon
                size="md"
                border={true}
                displayName={provider?.name}
                logoUrl={provider?.logo}
                showTooltip={true}
              />
              <span>{row.original.name}</span>
            </div>
          );
        },
      },
      {
        accessorKey: 'scope',
        size: 100,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Scope')}
            icon={Globe}
          />
        ),
        cell: ({ row }) => {
          const connection = row.original;
          if (connection.scope === SecretManagerConnectionScope.PLATFORM) {
            return <Badge variant="outline">{t('Organization')}</Badge>;
          }
          return <Badge variant="outline">{t('Project')}</Badge>;
        },
      },
      {
        accessorKey: 'connection',
        size: 100,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Status')}
            icon={Activity}
          />
        ),
        cell: ({ row }) => {
          const { configured, connected } = row.original.connection;
          if (!configured) {
            return (
              <StatusBadge
                status={SecretManagerStatus.NOT_CONFIGURED}
                icon="auto"
                text={t('Not configured')}
              />
            );
          }
          if (connected) {
            return (
              <StatusBadge
                status={SecretManagerStatus.CONNECTED}
                icon="auto"
                text={t('Connected')}
              />
            );
          }
          return (
            <StatusBadge
              status={SecretManagerStatus.DISCONNECTED}
              icon="auto"
              text={t('Disconnected')}
            />
          );
        },
      },
      {
        id: 'actions',
        cell: ({ row }) => (
          <SecretManagerRowActions
            connection={row.original}
            onDelete={() =>
              deleteConnection({
                id: row.original.id,
                name: row.original.name,
              })
            }
          />
        ),
      },
    ],
    [deleteConnection],
  );

  return (
    <AdminPage>
      <AdminPageHeader>
        <AddEditSecretManagerConnectionDialog>
          <AnimatedIconButton
            icon={PlusIcon}
            iconSize={16}
            {...adminControl(AdminControl.SECRET_MANAGERS_CONNECTION_OPEN)}
          >
            {t('Connect secret manager')}
          </AnimatedIconButton>
        </AddEditSecretManagerConnectionDialog>
      </AdminPageHeader>
      <AdminDataTable
        emptyStateTextTitle={t('No secret managers yet')}
        emptyStateTextDescription={t(
          'Connect one to keep connection secrets in your own vault.',
        )}
        emptyStateIcon={<KeyRound />}
        columns={columns}
        page={page}
        isLoading={isSample ? false : isLoading}
        isError={isSample ? false : isConnectionsError}
        errorStateEntity={t('secret managers')}
        onRetry={refetchConnections}
        pageInBrowser
        hideFooterUntilNeeded
      />
    </AdminPage>
  );
};

export default SecretManagersPage;

const SecretManagerRowActions = ({
  connection,
  onDelete,
}: {
  connection: SecretManagerConnectionWithStatus;
  onDelete: () => Promise<unknown>;
}) => {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { mutate: clearCache, isPending: isClearingCache } =
    secretManagersHooks.useClearCache();
  return (
    <>
      <AdminRowMenu
        items={[
          {
            label: t('Edit'),
            icon: Pencil,
            onSelect: () => setEditOpen(true),
            controlId: AdminControl.SECRET_MANAGERS_CONNECTION_EDIT_OPEN,
          },
          {
            label: isClearingCache ? t('Clearing cache…') : t('Clear cache'),
            icon: RefreshCcw,
            disabled: isClearingCache,
            onSelect: () => clearCache(connection.id),
            controlId: AdminControl.SECRET_MANAGERS_CACHE_RUN,
          },
          {
            label: t('Delete'),
            icon: Trash,
            destructive: true,
            onSelect: () => setDeleteOpen(true),
            controlId: AdminControl.SECRET_MANAGERS_CONNECTION_DELETE_OPEN,
          },
        ]}
      />
      <AddEditSecretManagerConnectionDialog
        connection={connection}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <ConfirmationDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        errorTitle={t("Couldn't delete secret manager")}
        buttonText={t('Delete')}
        pendingText={t('Deleting…')}
        title={t('Delete secret manager?')}
        itemName={connection.name}
        message={t(
          'Connections that get their secrets from it will stop working, and so will the flows that use them.',
        )}
        entityName={connection.name}
        controlId={AdminControl.SECRET_MANAGERS_CONNECTION_DELETE_CONFIRM}
        mutationFn={async () => {
          await onDelete();
        }}
      />
    </>
  );
};
