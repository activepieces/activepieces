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
  const isGlobalConnection = connection.scope === AppConnectionScope.PLATFORM;
  return (
    <CreateOrEditConnectionDialog
      key={connection.id}
      reconnectConnection={connection}
      isGlobalConnection={isGlobalConnection}
      projectId={isGlobalConnection ? undefined : connection.projectIds[0]}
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

export { ReconnectButtonDialog, ReconnectConnectionDialog };

type ReconnectButtonDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  onConnectionCreated: () => void;
  hasPermission: boolean;
};

type ReconnectConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReconnected: () => void;
};
