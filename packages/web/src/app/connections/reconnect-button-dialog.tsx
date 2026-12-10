import {
  AppConnectionScope,
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Cable } from 'lucide-react';
import { useState } from 'react';

import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { piecesHooks } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';

const ReconnectButtonDialog = ({
  connection,
  onConnectionCreated,
  hasPermission,
}: ReconnectButtonDialogProps) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              onClick={() => setOpen(true)}
              disabled={!hasPermission}
              variant={'ghost'}
              aria-label={t('Reconnect')}
              {...adminControl(
                AdminControl.CONNECTIONS_CONNECTION_RECONNECT_OPEN,
              )}
            >
              <Cable className="h-4 w-4" />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {!hasPermission ? (
            <p>{t('Permission needed')}</p>
          ) : (
            <p>{t('Reconnect')}</p>
          )}
        </TooltipContent>
      </Tooltip>
      <ReconnectConnectionDialog
        connection={connection}
        open={open}
        onOpenChange={setOpen}
        onReconnected={onConnectionCreated}
      />
    </>
  );
};

const ReconnectConnectionDialog = ({
  connection,
  open,
  onOpenChange,
  onReconnected,
}: ReconnectConnectionDialogProps) => {
  const { pieceModel, isLoading } = piecesHooks.usePiece({
    name: connection.pieceName,
    version: connection.pieceVersion,
    enabled: open,
  });
  if (!open || isLoading || !pieceModel) {
    return null;
  }
  return (
    <CreateOrEditConnectionDialog
      reconnectConnection={connection}
      isGlobalConnection={connection.scope === AppConnectionScope.PLATFORM}
      piece={pieceModel}
      open={open}
      setOpen={(nextOpen, reconnected) => {
        onOpenChange(nextOpen);
        if (reconnected) {
          onReconnected();
        }
      }}
    />
  );
};

function isSharedWithOthers(connection: AppConnectionWithoutSensitiveData) {
  return (
    connection.scope === AppConnectionScope.PLATFORM &&
    connection.projectIds.length > 1
  );
}

function ConfirmSharedReconnectDialog({
  connection,
  onCancel,
  onConfirm,
}: {
  connection: AppConnectionWithoutSensitiveData;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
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

/** Asks first when reconnecting would switch the account in several projects. */
function useSharedReconnectConfirm(
  onReconnect: (connection: AppConnectionWithoutSensitiveData) => void,
) {
  const [pending, setPending] =
    useState<AppConnectionWithoutSensitiveData | null>(null);
  const requestReconnect = (connection: AppConnectionWithoutSensitiveData) =>
    isSharedWithOthers(connection)
      ? setPending(connection)
      : onReconnect(connection);
  const confirmDialog = pending && (
    <ConfirmSharedReconnectDialog
      connection={pending}
      onCancel={() => setPending(null)}
      onConfirm={() => {
        setPending(null);
        onReconnect(pending);
      }}
    />
  );
  return { requestReconnect, confirmDialog };
}

export {
  ReconnectButtonDialog,
  ReconnectConnectionDialog,
  useSharedReconnectConfirm,
};

type ReconnectConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReconnected: () => void;
};

type ReconnectButtonDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  onConnectionCreated: () => void;
  hasPermission: boolean;
};
