import { PieceMetadataModel } from '@activepieces/pieces-framework';
import {
  AppConnectionScope,
  AppConnectionStatus,
  PlatformAppConnectionsListItem,
} from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { AdminSection, SettingsPanel, StatusDot } from '@/app/components/admin';
import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { ReconnectPlatformConnectionDialog } from '@/app/routes/platform/connections/connection-dialogs';
import { connectionLabels } from '@/app/routes/platform/connections/connection-labels';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { platformAppConnectionsApi } from '@/features/platform-admin/api/platform-app-connections-api';
import { projectHooks } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { connectionHealthUtils } from '@/lib/statuses';

import { piecesV5Keys } from '../pieces-v5-api';

import { PiecePageAddRow, PiecePageRow } from './piece-page-rows';

export function PieceConnectionsSection({
  piece,
  total,
}: {
  piece: PieceMetadataModel;
  total: number | undefined;
}) {
  const { platform } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [reconnecting, setReconnecting] =
    useState<PlatformAppConnectionsListItem | null>(null);
  const { data: platformsData } = projectHooks.useProjectsForPlatforms();
  const platformProjectCount = platformsData?.find(
    (entry) => entry.platformId === platform.id,
  )?.projects.length;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['platform-app-connections', 'piece-page', piece.name],
    queryFn: () => fetchTopConnections(piece.name),
  });
  const connectionsLink = `/platform/connections?pieceName=${encodeURIComponent(
    piece.name,
  )}`;
  const shown = data?.connections ?? [];
  const hasMore = total !== undefined ? total > shown.length : data?.hasMore;

  return (
    <AdminSection title={t('Connections')}>
      {isError ? (
        <DataFetchErrorState entity={t('connections')} onRetry={refetch} />
      ) : (
        <SettingsPanel flush>
          {isLoading && (
            <div className="flex flex-col gap-2 px-5 py-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          )}
          {!isLoading && shown.length === 0 && (
            <PiecePageRow
              title={t('No connections yet')}
              meta={t('Connections people create to {piece} show here.', {
                piece: piece.displayName,
              })}
            />
          )}
          {shown.map((connection) => (
            <PiecePageRow
              key={connection.id}
              title={<span className="truncate">{connection.displayName}</span>}
              meta={connectionMeta({ connection, platformProjectCount })}
              onClick={() => navigate(connectionLink(connection))}
              action={
                connection.status === AppConnectionStatus.ERROR && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-accent-11"
                    onClick={() => setReconnecting(connection)}
                  >
                    {t('Reconnect')}
                  </Button>
                )
              }
            >
              <StatusDot
                status={connectionHealthUtils.ofConnection(connection.status)}
              >
                {connectionLabels.status(connection.status)}
              </StatusDot>
            </PiecePageRow>
          ))}
          {hasMore && (
            <Link
              to={connectionsLink}
              className="flex items-center gap-1 px-5 py-3 text-sm text-accent-11 hover:underline"
            >
              {total !== undefined
                ? t('See all {count} in Connections', { count: total })
                : t('See all in Connections')}
              <ChevronRight className="size-4" />
            </Link>
          )}
          {platform.plan.globalConnectionsEnabled && piece.auth && (
            <PiecePageAddRow
              label={t('Add a global connection')}
              onClick={() => setCreateOpen(true)}
            />
          )}
        </SettingsPanel>
      )}
      {reconnecting && (
        <ReconnectPlatformConnectionDialog
          connection={reconnecting}
          open={true}
          onOpenChange={(open) => {
            if (!open) {
              setReconnecting(null);
            }
          }}
          onReconnected={() => {
            queryClient
              .invalidateQueries({ queryKey: ['platform-app-connections'] })
              .catch(() => undefined);
            queryClient
              .invalidateQueries({ queryKey: piecesV5Keys.connectionCounts })
              .catch(() => undefined);
          }}
        />
      )}
      {createOpen && (
        <CreateOrEditConnectionDialog
          piece={piece}
          open={createOpen}
          reconnectConnection={null}
          isGlobalConnection={true}
          setOpen={(open, connection) => {
            setCreateOpen(open);
            if (connection) {
              queryClient
                .invalidateQueries({ queryKey: ['platform-app-connections'] })
                .catch(() => undefined);
              queryClient
                .invalidateQueries({ queryKey: piecesV5Keys.connectionCounts })
                .catch(() => undefined);
            }
          }}
        />
      )}
    </AdminSection>
  );
}

async function fetchTopConnections(pieceName: string) {
  const [errors, latest] = await Promise.all([
    platformAppConnectionsApi.list({
      pieceName: [pieceName],
      status: [AppConnectionStatus.ERROR],
      limit: 2,
    }),
    platformAppConnectionsApi.list({ pieceName: [pieceName], limit: 2 }),
  ]);
  const merged = [
    ...errors.data,
    ...latest.data.filter(
      (connection) => !errors.data.some((error) => error.id === connection.id),
    ),
  ].slice(0, 2);
  return { connections: merged, hasMore: latest.next !== null };
}

function connectionLink(connection: PlatformAppConnectionsListItem) {
  const params = new URLSearchParams({
    pieceName: connection.pieceName,
    connectionId: connection.id,
  });
  if (connection.status === AppConnectionStatus.ERROR) {
    params.set('status', AppConnectionStatus.ERROR);
  }
  return `/platform/connections?${params.toString()}`;
}

function connectionMeta({
  connection,
  platformProjectCount,
}: {
  connection: PlatformAppConnectionsListItem;
  platformProjectCount: number | undefined;
}): string {
  const flows = t('{count, plural, one {# flow} other {# flows}}', {
    count: connection.flowIds?.length ?? 0,
  });
  if (connection.scope === AppConnectionScope.PLATFORM) {
    const count = connection.projects.length;
    const where =
      count > 0 && count === platformProjectCount
        ? t('All projects')
        : t('{count, plural, one {# project} other {# projects}}', { count });
    return [t('Global'), where, flows].join(' · ');
  }
  return [
    t('Project'),
    connection.projects[0]?.displayName,
    connectionLabels.ownerName(connection),
    flows,
  ]
    .filter((part) => part)
    .join(' · ');
}
