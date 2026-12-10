import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Cable,
  Copy,
  ExternalLink,
  Pencil,
  RefreshCw,
  Replace,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { ReconnectConnectionDialog } from '@/app/connections/reconnect-button-dialog';
import { ReplaceConnectionForProjectDialog } from '@/app/connections/replace-connection-for-project-dialog';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  RenameConnectionDialog,
  appConnectionsApi,
  appConnectionsMutations,
} from '@/features/connections';

import { RowMenuItem, RowMenuTrigger } from './row-menu';

export function useConnectionActions({
  access,
  projectId,
  onChanged,
}: {
  access: ConnectionAccess;
  projectId: string;
  onChanged: () => void;
}) {
  const [action, setAction] = useState<ConnectionAction | null>(null);
  const close = () => setAction(null);

  const requestReconnect = (connection: AppConnectionWithoutSensitiveData) =>
    setAction({
      kind: isSharedWithOthers(connection) ? 'confirm-reconnect' : 'reconnect',
      connection,
    });

  const dialogs = action && (
    <>
      <ConfirmSharedReconnectDialog
        connection={action.connection}
        open={action.kind === 'confirm-reconnect'}
        onOpenChange={(open) => !open && close()}
        onConfirm={() =>
          setAction({ kind: 'reconnect', connection: action.connection })
        }
      />
      <ReconnectConnectionDialog
        connection={action.connection}
        open={action.kind === 'reconnect'}
        onOpenChange={(open) => !open && close()}
        onReconnected={onChanged}
      />
      <RenameConnectionDialog
        connection={action.connection}
        open={action.kind === 'rename'}
        onOpenChange={(open) => !open && close()}
        onRenamed={onChanged}
      />
      {access.showReplace && (
        <ReplaceConnectionForProjectDialog
          projectId={projectId}
          source={action.connection}
          open={action.kind === 'replace'}
          onOpenChange={(open) => !open && close()}
          onConnectionMerged={onChanged}
        />
      )}
      <DeleteConnectionsDialog
        connections={[action.connection]}
        projectId={projectId}
        title={t('Delete connection "{name}"?', {
          name: action.connection.displayName,
        })}
        message={t(
          'This deletes the saved sign-in. It cannot be undone.',
        )}
        buttonText={t('Delete connection')}
        open={action.kind === 'delete'}
        onOpenChange={(open) => !open && close()}
        mutationFn={async () => {
          await appConnectionsApi.delete(action.connection.id);
          onChanged();
        }}
      />
    </>
  );

  return { setAction, requestReconnect, dialogs };
}

export function ConnectionRowMenu({
  connection,
  access,
  onAction,
  onReconnect,
}: {
  connection: AppConnectionWithoutSensitiveData;
  access: ConnectionAccess;
  onAction: (action: ConnectionAction) => void;
  onReconnect: (connection: AppConnectionWithoutSensitiveData) => void;
}) {
  const navigate = useNavigate();
  const { mutate: revalidate } =
    appConnectionsMutations.useRevalidateConnection();
  const shared = connection.scope === AppConnectionScope.PLATFORM;
  const editReason = getEditReason({ connection, access });
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <RowMenuTrigger
          aria-label={t('Actions for {name}', { name: connection.displayName })}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <RowMenuItem
          icon={Cable}
          disabledReason={editReason}
          onSelect={() => onReconnect(connection)}
        >
          {connection.status === AppConnectionStatus.MISSING
            ? t('Connect')
            : t('Reconnect')}
        </RowMenuItem>
        {connection.status !== AppConnectionStatus.MISSING && (
          <RowMenuItem
            icon={RefreshCw}
            disabledReason={editReason}
            onSelect={() => revalidate(connection.id)}
          >
            {t('Check connection')}
          </RowMenuItem>
        )}
        <RowMenuItem
          icon={Pencil}
          disabledReason={editReason}
          onSelect={() => onAction({ kind: 'rename', connection })}
        >
          {t('Rename')}
        </RowMenuItem>
        {!shared && access.showReplace && (
          <RowMenuItem
            icon={Replace}
            disabledReason={
              access.canReplace
                ? undefined
                : t('Only members who can replace connections can do this')
            }
            onSelect={() => onAction({ kind: 'replace', connection })}
          >
            {t('Replace in flows…')}
          </RowMenuItem>
        )}
        <RowMenuItem
          icon={Copy}
          onSelect={() =>
            clipboardUtils.copy({ value: connection.externalId })
          }
        >
          {t('Copy external ID')}
        </RowMenuItem>
        {shared && access.isPlatformAdmin && (
          <RowMenuItem
            icon={ExternalLink}
            onSelect={() =>
              navigate(
                `/platform/connections?displayName=${encodeURIComponent(
                  connection.displayName,
                )}`,
              )
            }
          >
            {t('Manage sharing in Admin')}
          </RowMenuItem>
        )}
        {!shared && (
          <>
            <DropdownMenuSeparator />
            <RowMenuItem
              icon={Trash2}
              destructive
              disabledReason={editReason}
              onSelect={() => onAction({ kind: 'delete', connection })}
            >
              {t('Delete')}
            </RowMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function getEditReason({
  connection,
  access,
}: {
  connection: AppConnectionWithoutSensitiveData;
  access: ConnectionAccess;
}): string | undefined {
  if (connection.scope === AppConnectionScope.PLATFORM) {
    return access.isPlatformAdmin
      ? undefined
      : t('Only admins can change shared connections');
  }
  return access.canWrite
    ? undefined
    : t('Only members who can edit connections can do this');
}

function ConfirmSharedReconnectDialog({
  connection,
  open,
  onOpenChange,
  onConfirm,
}: {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-[400px]">
        <DialogHeader className="mb-0">
          <DialogTitle>
            {t('Reconnect "{name}"?', { name: connection.displayName })}
          </DialogTitle>
          <DialogDescription>
            {t('reconnectSharedConnection', {
              count: connection.projectIds.length,
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-0">
          <DialogClose asChild>
            <Button type="button" variant="outline" autoFocus>
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="button" onClick={onConfirm}>
            {t('Reconnect')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function isSharedWithOthers(connection: AppConnectionWithoutSensitiveData) {
  return (
    connection.scope === AppConnectionScope.PLATFORM &&
    connection.projectIds.length > 1
  );
}

export type ConnectionAccess = {
  canWrite: boolean;
  canReplace: boolean;
  showReplace: boolean;
  isPlatformAdmin: boolean;
};

export type ConnectionAction = {
  kind: 'confirm-reconnect' | 'reconnect' | 'rename' | 'replace' | 'delete';
  connection: AppConnectionWithoutSensitiveData;
};
