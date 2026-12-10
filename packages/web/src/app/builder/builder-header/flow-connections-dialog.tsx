import {
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  ConnectionReplaceSource,
  TelemetryEventName,
} from '@activepieces/shared';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { flowCanvasHooks } from '@/app/builder/flow-canvas/hooks';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { appConnectionsHooks } from '@/features/connections';
import { PieceIconWithPieceName } from '@/features/pieces';

import { ReplaceConnectionForFlowDialog } from './replace-connection-for-flow-dialog';

export const FlowConnectionsDialog = ({
  isFlowLocked,
  open,
  onOpenChange,
}: {
  isFlowLocked: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { flowConnections, isError, refetch } =
    flowCanvasHooks.useFlowConnections();
  const { showReplace, hasPermissionToReplace } =
    appConnectionsHooks.useReplaceConnectionAccess();
  const { capture } = useTelemetry();
  const [connectionToReplace, setConnectionToReplace] =
    useState<AppConnectionWithoutSensitiveData | null>(null);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[600px] gap-4">
          <DialogHeader>
            <DialogTitle>{t('Connections in this flow')}</DialogTitle>
            {showReplace && (
              <DialogDescription>
                {t('Replacing a connection updates every step that uses it.')}
              </DialogDescription>
            )}
          </DialogHeader>
          {isError ? (
            <DataFetchErrorState
              entity={t('connections')}
              onRetry={refetch}
              className="py-6"
            />
          ) : flowConnections.length === 0 ? (
            <p className="text-sm text-gray-11">
              {t('No step in this flow uses a connection yet.')}
            </p>
          ) : (
            <ScrollArea viewPortClassName="max-h-[400px]">
              <div className="flex flex-col">
                {flowConnections.map(({ connection, stepCount }) => (
                  <div
                    key={connection.id}
                    className="flex items-center gap-3 border-b border-gray-6 py-2 last:border-b-0"
                  >
                    <PieceIconWithPieceName
                      pieceName={connection.pieceName}
                      size="sm"
                      border={false}
                    />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <TextWithTooltip tooltipMessage={connection.displayName}>
                        <p className="truncate text-sm">
                          {connection.displayName}
                        </p>
                      </TextWithTooltip>
                      <span className="text-xs text-gray-11">
                        {t('usedInStepsCount', { count: stepCount })}
                      </span>
                    </div>
                    {connection.status !== AppConnectionStatus.ACTIVE && (
                      <StatusBadge
                        status={connection.status}
                        icon={TriangleAlert}
                        text={
                          connection.status === AppConnectionStatus.MISSING
                            ? t('Not connected')
                            : t('Needs reconnecting')
                        }
                      />
                    )}
                    {showReplace && (
                      <PermissionNeededTooltip
                        hasPermission={hasPermissionToReplace}
                      >
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!hasPermissionToReplace || isFlowLocked}
                          onClick={() => {
                            onOpenChange(false);
                            setConnectionToReplace(connection);
                            capture({
                              name: TelemetryEventName.CONNECTION_REPLACE_OPENED,
                              payload: {
                                source:
                                  ConnectionReplaceSource.BUILDER_CONNECTIONS_BUTTON,
                                pieceName: connection.pieceName,
                              },
                            });
                          }}
                        >
                          {t('Replace')}
                        </Button>
                      </PermissionNeededTooltip>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
      {connectionToReplace && (
        <ReplaceConnectionForFlowDialog
          sourceConnection={connectionToReplace}
          source={ConnectionReplaceSource.BUILDER_CONNECTIONS_BUTTON}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setConnectionToReplace(null);
            }
          }}
        />
      )}
    </>
  );
};

export const ReconnectNeededChip = ({ onClick }: { onClick: () => void }) => {
  const { flowConnections } = flowCanvasHooks.useFlowConnections();
  const brokenCount = flowConnections.filter(
    ({ connection }) => connection.status !== AppConnectionStatus.ACTIVE,
  ).length;
  if (brokenCount === 0) {
    return null;
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-warning-11 hover:text-warning-11"
      onClick={onClick}
    >
      <TriangleAlert className="size-4" />
      {t('connectionsNeedReconnecting', { count: brokenCount })}
    </Button>
  );
};
