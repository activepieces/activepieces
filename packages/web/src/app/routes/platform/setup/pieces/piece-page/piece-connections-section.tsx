import { PieceMetadataModel } from '@activepieces/pieces-framework';
import {
  AppConnectionStatus,
  PieceConnectionCount,
  PlatformAppConnectionsListItem,
} from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { AdminSection, SettingsPanel, StatusDot } from '@/app/components/admin';
import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { globalConnectionAccessUtils } from '@/app/connections/global-connection-access-fields';
import { ReconnectPlatformConnectionDialog } from '@/app/routes/platform/connections/connection-dialogs';
import { connectionLabels } from '@/app/routes/platform/connections/connection-labels';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { platformAppConnectionsApi } from '@/features/platform-admin/api/platform-app-connections-api';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { connectionHealthUtils } from '@/lib/statuses';

import { piecesV5Keys, piecesV5Queries } from '../pieces-v5-api';

import { PiecePageAddRow, PiecePageRow } from './piece-page-rows';

export function PieceConnectionsSection({
  piece,
}: {
  piece: PieceMetadataModel;
}) {
  const { platform } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [reconnecting, setReconnecting] =
    useState<PlatformAppConnectionsListItem | null>(null);
  const { data: projects } = projectCollectionUtils.useAll();
  const teamProjectIds = globalConnectionAccessUtils.teamProjectIds(
    projects ?? [],
  );
  const countsQuery = piecesV5Queries.useConnectionCounts();
  const counts = countsQuery.isSuccess
    ? countsQuery.data.get(piece.name) ?? emptyCount(piece.name)
    : undefined;
  const includeErrors = counts === undefined || counts.errorCount > 0;
  const topConnectionsQuery = useQuery({
    queryKey: piecesV5Keys.topConnections({
      pieceName: piece.name,
      includeErrors,
    }),
    queryFn: () =>
      fetchTopConnections({ pieceName: piece.name, includeErrors }),
    enabled: !countsQuery.isPending && counts?.total !== 0,
  });
  const { data, isError, refetch } = topConnectionsQuery;
  const isLoading = countsQuery.isPending || topConnectionsQuery.isLoading;
  const connectionsLink = `/platform/connections?pieceName=${encodeURIComponent(
    piece.name,
  )}`;
  const shown = data?.connections ?? [];
  const total = counts?.total;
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
              meta={connectionMeta({ connection, teamProjectIds })}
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
            }
          }}
        />
      )}
    </AdminSection>
  );
}

async function fetchTopConnections({
  pieceName,
  includeErrors,
}: {
  pieceName: string;
  includeErrors: boolean;
}) {
  const [errors, latest] = await Promise.all([
    includeErrors
      ? platformAppConnectionsApi.list({
          pieceName: [pieceName],
          status: [AppConnectionStatus.ERROR],
          limit: TOP_CONNECTIONS_LIMIT,
        })
      : null,
    platformAppConnectionsApi.list({
      pieceName: [pieceName],
      limit: TOP_CONNECTIONS_LIMIT,
    }),
  ]);
  const errorConnections = errors?.data ?? [];
  const merged = [
    ...errorConnections,
    ...latest.data.filter(
      (connection) =>
        !errorConnections.some((error) => error.id === connection.id),
    ),
  ].slice(0, TOP_CONNECTIONS_LIMIT);
  return { connections: merged, hasMore: latest.next !== null };
}

function emptyCount(pieceName: string): PieceConnectionCount {
  return { pieceName, total: 0, errorCount: 0 };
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
  teamProjectIds,
}: {
  connection: PlatformAppConnectionsListItem;
  teamProjectIds: string[];
}): string {
  const flows = t('{count, plural, one {# flow} other {# flows}}', {
    count: connection.flowIds?.length ?? 0,
  });
  if (connectionLabels.isGlobal(connection)) {
    return [
      t('Global'),
      globalScopeLabel({ connection, teamProjectIds }),
      flows,
    ].join(' · ');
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

function globalScopeLabel({
  connection,
  teamProjectIds,
}: {
  connection: PlatformAppConnectionsListItem;
  teamProjectIds: string[];
}): string {
  const count = connection.projects.length;
  if (count === 0) {
    return t('No projects');
  }
  const sharedWithAll = globalConnectionAccessUtils.isSharedWithAllProjects({
    projectIds: connection.projectIds,
    preSelectForNewProjects: connection.preSelectForNewProjects ?? false,
    allProjectIds: teamProjectIds,
  });
  return sharedWithAll
    ? t('All projects')
    : t('{count, plural, one {# project} other {# projects}}', { count });
}

const TOP_CONNECTIONS_LIMIT = 2;
