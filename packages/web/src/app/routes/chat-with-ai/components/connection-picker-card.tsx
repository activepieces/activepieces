import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  pickDefaultConnectionExternalId,
} from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Check, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { useSharedReconnectConfirm } from '@/app/connections/reconnect-button-dialog';
import { Button } from '@/components/ui/button';
import { chatApi } from '@/features/chat/lib/chat-api';
import { appConnectionsApi } from '@/features/connections/api/app-connections';
import { piecesHooks } from '@/features/pieces';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { authenticationSession } from '@/lib/authentication-session';

import {
  ConnectionPickerData,
  isConnectionHealthy,
  normalizePieceName,
  resolveConnectionCardState,
} from '../lib/message-parsers';
import { useConversationId } from '../lib/use-conversation-id';

import { AskCard } from './chat-ui/ask-card';
import { CardFooter } from './chat-ui/card-footer';
import { ChoiceRow, ChoiceText } from './chat-ui/choice-row';
import {
  matchesQuery,
  OneRowCard,
  PICKER_SEARCH_MIN,
  PickerLink,
  PickerNoMatch,
  PickerSearch,
} from './chat-ui/picker-parts';
import { StatusCardHeader, StatusCardTile } from './chat-ui/status-card';
import { useRovingFocus } from './chat-ui/use-roving-focus';

const RECONNECTED_VISIBLE_MS = 2000;

type PickerConnection = NonNullable<
  ConnectionPickerData['connections']
>[number];

function connectionStatusLabel(status: AppConnectionStatus): string {
  return status === AppConnectionStatus.MISSING ? t('Missing') : t('Expired');
}

function SelectedState({
  pieceName,
  connection,
  displayName,
}: {
  pieceName: string;
  connection: PickerConnection;
  displayName: string;
}) {
  return (
    <motion.div
      className="rounded-xl border bg-gray-1 overflow-hidden my-2"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <div className="p-4 flex items-center gap-3">
        <div className="relative">
          <PieceIconWithPieceName
            pieceName={pieceName}
            size="sm"
            border={false}
            showTooltip={false}
          />
          <div className="absolute -bottom-0.5 -right-0.5 bg-success-9 rounded-full p-0.5">
            <Check className="h-2 w-2 text-on-success" />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold">{connection.label}</div>
          <div className="text-xs text-gray-11">
            {t('Using this {name} account', { name: displayName })}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function useLiveConnections({
  connections,
  pieceName,
  enabled,
  refreshKey,
}: {
  connections: ConnectionPickerData['connections'];
  pieceName: string;
  enabled: boolean;
  refreshKey: number;
}): {
  statuses: Record<string, AppConnectionStatus>;
  fullConnections: Record<string, AppConnectionWithoutSensitiveData>;
  isLoading: boolean;
} {
  const [statuses, setStatuses] = useState<Record<string, AppConnectionStatus>>(
    {},
  );
  const [isLoading, setIsLoading] = useState(false);
  const fullConnectionsRef = useRef<
    Record<string, AppConnectionWithoutSensitiveData>
  >({});

  const projectIdsKey = useMemo(
    () =>
      [...new Set((connections ?? []).map((c) => c.projectId))]
        .sort()
        .join(','),
    [connections],
  );

  useEffect(() => {
    if (!enabled || !projectIdsKey) return;
    let cancelled = false;
    setIsLoading(true);

    const projectIds = projectIdsKey.split(',');

    void Promise.all(
      projectIds.map(async (projectId) => {
        const effectiveProjectId =
          projectId || authenticationSession.getProjectId();
        if (!effectiveProjectId) return [];
        const result = await appConnectionsApi.list({
          projectId: effectiveProjectId,
          pieceName: [pieceName],
          limit: 100,
        });
        return result.data;
      }),
    )
      .then((results) => {
        if (cancelled) return;
        const statusMap: Record<string, AppConnectionStatus> = {};
        const connMap: Record<string, AppConnectionWithoutSensitiveData> = {};
        for (const conns of results) {
          for (const conn of conns) {
            statusMap[conn.externalId] = conn.status;
            connMap[conn.externalId] = conn;
          }
        }
        fullConnectionsRef.current = connMap;
        setStatuses(statusMap);
        setIsLoading(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectIdsKey, pieceName, enabled, refreshKey]);

  return { statuses, fullConnections: fullConnectionsRef.current, isLoading };
}

export function ConnectionPickerCard({
  picker,
  onResolve,
  onDismiss,
  isInteractive = true,
  selectedProjectId,
  selectedConnectionLabel,
}: ConnectionPickerCardProps) {
  const queryClient = useQueryClient();
  const conversationId = useConversationId();
  const pieceName = normalizePieceName(picker.piece);
  const shouldFetch =
    !picker.connections?.length && !!conversationId && isInteractive;
  const {
    data: fetchedConnections,
    isLoading: isFetchingConnections,
    isError: connectionsFailed,
    isFetching: isRefetchingConnections,
    refetch: refetchConnections,
  } = useQuery({
    queryKey: ['chat-picker-connections', conversationId, pieceName],
    queryFn: async () => {
      const { connections, reconnectOnly, projectId } =
        await chatApi.getPickerConnections({
          conversationId: conversationId!,
          pieceName,
        });
      return {
        reconnectOnly,
        pinnedProjectId: projectId ?? null,
        connections: connections.map((c) => ({
          ...c,
          status: c.status as AppConnectionStatus,
        })),
      };
    },
    enabled: shouldFetch,
    retry: false,
  });

  const [added, setAdded] = useState<PickerConnection[]>([]);
  const reconnectOnly = fetchedConnections?.reconnectOnly ?? false;
  const filteredPicker = useMemo(() => {
    const listed = picker.connections ?? fetchedConnections?.connections ?? [];
    const resolvedConnections = [
      ...listed,
      ...added.filter(
        (a) => !listed.some((c) => c.externalId === a.externalId),
      ),
    ];
    if (!selectedProjectId)
      return { ...picker, connections: resolvedConnections };
    const filtered = resolvedConnections.filter(
      (c) => c.projectId === selectedProjectId,
    );
    return { ...picker, connections: filtered };
  }, [picker, fetchedConnections, added, selectedProjectId]);
  const { pieceModel, isLoading: isPieceLoading } = piecesHooks.usePiece({
    name: pieceName,
  });
  const [connectDialogOpen, setConnectDialogOpen] = useState(false);
  const [reconnectProjectId, setReconnectProjectId] = useState<string | null>(
    null,
  );
  const [reconnectConnection, setReconnectConnection] =
    useState<AppConnectionWithoutSensitiveData | null>(null);
  const [selectedConnection, setSelectedConnection] =
    useState<PickerConnection | null>(null);
  const [userSelectedExternalId, setUserSelectedExternalId] = useState<
    string | null
  >(null);
  const [resolveOnSave, setResolveOnSave] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [reconnectedId, setReconnectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const {
    statuses: liveStatuses,
    fullConnections,
    isLoading: isLoadingStatuses,
  } = useLiveConnections({
    connections: filteredPicker.connections,
    pieceName,
    enabled: isInteractive && !selectedConnection,
    refreshKey,
  });

  useEffect(() => {
    if (!reconnectedId) return;
    const timer = setTimeout(
      () => setReconnectedId(null),
      RECONNECTED_VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [reconnectedId]);

  const statusOf = (conn: PickerConnection): AppConnectionStatus =>
    conn.externalId === reconnectedId
      ? AppConnectionStatus.ACTIVE
      : liveStatuses[conn.externalId] ?? conn.status;

  const healthyConnections = filteredPicker.connections.filter((c) =>
    isConnectionHealthy(statusOf(c)),
  );

  const defaultExternalId = pickDefaultConnectionExternalId({
    healthy: healthyConnections,
    updatedByExternalId: Object.fromEntries(
      healthyConnections.map((c) => [
        c.externalId,
        fullConnections[c.externalId]?.updated,
      ]),
    ),
  });

  const selectedExternalId =
    userSelectedExternalId &&
    healthyConnections.some((c) => c.externalId === userSelectedExternalId)
      ? userSelectedExternalId
      : defaultExternalId;

  const name = filteredPicker.displayName;
  const connections = filteredPicker.connections;
  const chosen =
    healthyConnections.find((c) => c.externalId === selectedExternalId) ?? null;
  const searchable = connections.length >= PICKER_SEARCH_MIN;
  const matching = connections.filter((c) =>
    matchesQuery({ query: search, texts: [c.label, c.project] }),
  );
  const rows =
    chosen && !matching.includes(chosen) ? [chosen, ...matching] : matching;
  const rowDisabled = (conn: PickerConnection) =>
    reconnectOnly || !isConnectionHealthy(statusOf(conn));
  const roving = useRovingFocus({
    count: rows.length,
    current: rows.findIndex((c) => c.externalId === selectedExternalId),
    isDisabled: (index) => rowDisabled(rows[index]),
    onMove: (index) => setUserSelectedExternalId(rows[index].externalId),
  });

  const resolveWith = (conn: PickerConnection) => {
    setSelectedConnection(conn);
    onResolve({
      connectionExternalId: conn.externalId,
      projectId: conn.projectId,
      label: conn.label,
    });
  };

  const { requestReconnect, confirmDialog } = useSharedReconnectConfirm(
    (fullConnection) => {
      setResolveOnSave(reconnectOnly);
      setReconnectProjectId(
        filteredPicker.connections.find(
          (c) => c.externalId === fullConnection.externalId,
        )?.projectId ?? null,
      );
      setReconnectConnection(fullConnection);
      setConnectDialogOpen(true);
    },
  );
  const handleReconnect = (externalId: string) => {
    const fullConnection = fullConnections[externalId];
    if (!fullConnection) return;
    requestReconnect(fullConnection);
  };

  const handleNewConnection = (resolveNow: boolean) => {
    setResolveOnSave(resolveNow);
    setReconnectProjectId(
      reconnectOnly ? fetchedConnections?.pinnedProjectId ?? null : null,
    );
    setReconnectConnection(null);
    setConnectDialogOpen(true);
  };

  const handleSaved = (created: AppConnectionWithoutSensitiveData) => {
    queryClient
      .invalidateQueries({ queryKey: ['app-connections'] })
      .catch(() => undefined);
    queryClient
      .invalidateQueries({ queryKey: ['chat-picker-connections'] })
      .catch(() => undefined);
    setRefreshKey((key) => key + 1);
    const conn = filteredPicker.connections.find(
      (c) => c.externalId === created.externalId,
    ) ?? {
      label: created.displayName,
      project: '',
      externalId: created.externalId,
      projectId:
        reconnectProjectId ??
        selectedProjectId ??
        authenticationSession.getProjectId() ??
        '',
      status: AppConnectionStatus.ACTIVE,
    };
    if (resolveOnSave) {
      resolveWith(conn);
      return;
    }
    setAdded((prev) => [...prev, conn]);
    setUserSelectedExternalId(conn.externalId);
    setReconnectedId(reconnectConnection ? conn.externalId : null);
  };

  if (selectedConnection) {
    return (
      <SelectedState
        pieceName={pieceName}
        connection={selectedConnection}
        displayName={filteredPicker.displayName}
      />
    );
  }

  if (shouldFetch && isFetchingConnections) {
    return null;
  }

  if (!isInteractive) {
    const historyLabel = selectedConnectionLabel ?? filteredPicker.displayName;
    return (
      <SelectedState
        pieceName={pieceName}
        connection={{
          label: historyLabel,
          project: '',
          externalId: '',
          projectId: '',
          status: AppConnectionStatus.ACTIVE,
        }}
        displayName={filteredPicker.displayName}
      />
    );
  }

  const { offersOtherAccounts, canContinue } = resolveConnectionCardState({
    reconnectOnly,
    connectionsFailed,
    healthyCount: healthyConnections.length,
  });
  const tile = (
    <StatusCardTile
      kind="app"
      summary={{ logoUrl: pieceModel?.logoUrl, displayName: name }}
    />
  );
  const onlyRow = connections.length === 1 ? connections[0] : null;

  const card = connectionsFailed ? (
    <OneRowCard
      tile={tile}
      title={t('Which {name} account?', { name })}
      meta={t("Couldn't load your accounts")}
      metaTone="error"
      action={{
        label: t('Try again'),
        quiet: true,
        disabled: isRefetchingConnections,
        onClick: () => {
          refetchConnections().catch(() => undefined);
        },
      }}
      onSkip={onDismiss}
    />
  ) : connections.length === 0 ? (
    <OneRowCard
      tile={tile}
      title={
        reconnectOnly
          ? t('Connect {name} again', { name })
          : t('Connect {name}', { name })
      }
      meta={
        reconnectOnly
          ? t('The account was deleted')
          : t('No account connected yet')
      }
      action={{
        label: reconnectOnly ? t('Connect again') : t('Connect'),
        disabled: isPieceLoading,
        onClick: () => handleNewConnection(true),
      }}
      onSkip={onDismiss}
    />
  ) : reconnectOnly && onlyRow ? (
    <OneRowCard
      tile={tile}
      title={t('Reconnect {name}', { name })}
      meta={t('Sign in again')}
      action={{
        label: t('Reconnect'),
        ariaLabel: t('Reconnect {name}', { name: onlyRow.label }),
        disabled: isPieceLoading || !fullConnections[onlyRow.externalId],
        onClick: () => handleReconnect(onlyRow.externalId),
      }}
      onSkip={onDismiss}
    />
  ) : (
    <AskCard>
      <StatusCardHeader
        tile={tile}
        title={
          reconnectOnly
            ? t('Reconnect {name}', { name })
            : t('Which {name} account?', { name })
        }
        meta={
          reconnectOnly
            ? t('{count} accounts need a new sign-in', {
                count: connections.length,
              })
            : t('{count, plural, =1 {1 account} other {# accounts}}', {
                count: connections.length,
              })
        }
      />
      {searchable && (
        <PickerSearch
          value={search}
          placeholder={t('Search accounts')}
          onChange={setSearch}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              roving.focus();
            } else if (
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing &&
              canContinue
            ) {
              const top = search.trim()
                ? matching.find((c) => !rowDisabled(c))
                : chosen;
              if (!top) return;
              e.preventDefault();
              resolveWith(top);
            }
          }}
        />
      )}
      {rows.length > 0 && (
        <div
          role={reconnectOnly ? undefined : 'radiogroup'}
          aria-label={t('Which {name} account?', { name })}
          className="-mx-1 flex max-h-88 flex-col gap-1 overflow-y-auto px-1"
        >
          {rows.map((conn, index) => {
            const status = statusOf(conn);
            const disabled = rowDisabled(conn);
            const broken = !isConnectionHealthy(status);
            const description = broken
              ? [connectionStatusLabel(status), conn.project]
                  .filter(Boolean)
                  .join(' · ')
              : conn.project || undefined;
            return (
              <div key={conn.externalId} className="flex items-center gap-2">
                {reconnectOnly ? (
                  <div className="flex min-h-11 min-w-0 flex-1 items-center px-3 py-2.5 text-sm text-gray-12">
                    <ChoiceText
                      label={conn.label}
                      description={description}
                      singleLine
                    />
                  </div>
                ) : (
                  <ChoiceRow
                    ref={roving.register(index)}
                    className="min-w-0 flex-1"
                    kind="radio"
                    selected={
                      !disabled && conn.externalId === selectedExternalId
                    }
                    disabled={disabled}
                    label={conn.label}
                    description={description}
                    singleLine
                    trailing={
                      conn.externalId === reconnectedId && (
                        <span className="flex shrink-0 items-center gap-1 text-[13px] text-success-11">
                          <Check aria-hidden className="size-3.5" />
                          {t('Reconnected')}
                        </span>
                      )
                    }
                    tabIndex={roving.tabIndexFor(index)}
                    onSelect={() => setUserSelectedExternalId(conn.externalId)}
                    onKeyDown={(e) => {
                      if (roving.onArrowKey(index, e)) return;
                      if (e.key === ' ') {
                        e.preventDefault();
                        setUserSelectedExternalId(conn.externalId);
                      } else if (
                        e.key === 'Enter' &&
                        !disabled &&
                        canContinue
                      ) {
                        e.preventDefault();
                        resolveWith(conn);
                      }
                    }}
                  />
                )}
                {(broken || reconnectOnly) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="me-1 shrink-0 px-3"
                    aria-label={
                      status === AppConnectionStatus.MISSING
                        ? t('Connect {name}', { name: conn.label })
                        : t('Reconnect {name}', { name: conn.label })
                    }
                    disabled={
                      isPieceLoading ||
                      (status !== AppConnectionStatus.MISSING &&
                        !fullConnections[conn.externalId])
                    }
                    onClick={() =>
                      status === AppConnectionStatus.MISSING && !reconnectOnly
                        ? handleNewConnection(false)
                        : handleReconnect(conn.externalId)
                    }
                  >
                    {status === AppConnectionStatus.MISSING && !reconnectOnly
                      ? t('Connect')
                      : t('Reconnect')}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {matching.length === 0 && (
        <PickerNoMatch text={t('No matches')} onClear={() => setSearch('')} />
      )}
      {offersOtherAccounts && (
        <PickerLink
          icon={<Plus aria-hidden className="size-4" />}
          disabled={isPieceLoading}
          onClick={() => handleNewConnection(false)}
        >
          {t('Connect another account')}
        </PickerLink>
      )}
      <CardFooter
        leading={
          onDismiss ? { label: t('Skip'), onClick: onDismiss } : undefined
        }
        primary={
          reconnectOnly
            ? undefined
            : {
                label: t('Use this account'),
                disabled: !canContinue || !chosen || isLoadingStatuses,
                onClick: () => chosen && resolveWith(chosen),
              }
        }
      />
    </AskCard>
  );

  return (
    <>
      {card}
      {confirmDialog}

      {pieceModel && (
        <CreateOrEditConnectionDialog
          piece={pieceModel}
          open={connectDialogOpen}
          projectId={reconnectProjectId ?? selectedProjectId}
          setOpen={(open, createdConnection) => {
            setConnectDialogOpen(open);
            if (createdConnection) handleSaved(createdConnection);
          }}
          reconnectConnection={reconnectConnection}
          isGlobalConnection={
            reconnectConnection?.scope === AppConnectionScope.PLATFORM
          }
        />
      )}
    </>
  );
}

type ConnectionPickerCardProps = {
  picker: ConnectionPickerData;
  onResolve: (payload: Record<string, unknown>) => void;
  onDismiss?: () => void;
  isInteractive?: boolean;
  selectedProjectId?: string | null;
  selectedConnectionLabel?: string;
};
