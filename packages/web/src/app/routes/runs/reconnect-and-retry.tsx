import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  FlowRun,
  isFailedState,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Unplug } from 'lucide-react';
import { useState } from 'react';

import {
  ReconnectConnectionDialog,
  useSharedReconnectConfirm,
} from '@/app/connections/reconnect-button-dialog';
import { Button } from '@/components/ui/button';
import { appConnectionsQueries } from '@/features/connections';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';

export function ReconnectAndRetry({
  runs,
  onRetry,
}: {
  runs: FlowRun[];
  onRetry: (runs: FlowRun[]) => void;
}) {
  const projectId = authenticationSession.getProjectId()!;
  const { checkAccess } = useAuthorization();
  const allowed =
    checkAccess(Permission.WRITE_RUN) &&
    checkAccess(Permission.WRITE_APP_CONNECTION);
  const [reconnecting, setReconnecting] =
    useState<AppConnectionWithoutSensitiveData | null>(null);
  const { requestReconnect, confirmDialog } =
    useSharedReconnectConfirm(setReconnecting);

  const { data } = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      status: [AppConnectionStatus.ERROR],
      limit: CONNECTIONS_LIMIT,
    },
    extraKeys: [projectId, 'needs-reconnecting'],
    enabled: allowed,
  });

  const failedRuns = runs.filter((run) => isFailedState(run.status));
  const broken = mostAffecting({
    connections: data?.data ?? [],
    failedRuns,
  });

  if (!allowed || broken === null) {
    return null;
  }

  return (
    <div className="px-4 pb-2">
      <div
        role="status"
        className="flex flex-col items-start gap-2 rounded-lg bg-warning-3 px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3"
      >
        <span className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
          <Unplug
            className="mt-0.5 size-4 shrink-0 text-warning-11 sm:mt-0"
            aria-hidden
          />
          <span className="min-w-0 text-gray-12">
            {t(
              '{connection} needs reconnecting. {count, plural, =1 {1 failed run here used it.} other {# failed runs here used it.}}',
              {
                connection: broken.connection.displayName,
                count: broken.runs.length,
              },
            )}
          </span>
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => requestReconnect(broken.connection)}
        >
          {t('Reconnect and retry')}
        </Button>
      </div>
      {confirmDialog}
      {reconnecting && (
        <ReconnectConnectionDialog
          connection={reconnecting}
          open
          onOpenChange={(open) => !open && setReconnecting(null)}
          onReconnected={() => {
            setReconnecting(null);
            onRetry(broken.runs);
          }}
        />
      )}
    </div>
  );
}

function mostAffecting({
  connections,
  failedRuns,
}: {
  connections: AppConnectionWithoutSensitiveData[];
  failedRuns: FlowRun[];
}): { connection: AppConnectionWithoutSensitiveData; runs: FlowRun[] } | null {
  const ranked = connections
    .map((connection) => {
      const flowIds = new Set(connection.flowIds ?? []);
      return {
        connection,
        runs: failedRuns.filter((run) => flowIds.has(run.flowId)),
      };
    })
    .filter((entry) => entry.runs.length > 0)
    .sort((a, b) => b.runs.length - a.runs.length);
  return ranked[0] ?? null;
}

const CONNECTIONS_LIMIT = 100;
