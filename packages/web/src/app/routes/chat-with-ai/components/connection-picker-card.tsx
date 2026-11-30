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
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { chatApi } from '@/features/chat/lib/chat-api';
import { appConnectionsApi } from '@/features/connections/api/app-connections';
import { piecesHooks } from '@/features/pieces';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import {
  ConnectionPickerData,
  isConnectionHealthy,
  normalizePieceName,
  resolveConnectionCardState,
} from '../lib/message-parsers';
import { useConversationId } from '../lib/use-conversation-id';

import { AskCard } from './chat-ui/ask-card';
import {
  ChoiceActionRow,
  PickerLink,
  PickerSearch,
} from './chat-ui/picker-parts';
import { StatusCardHeader, StatusCardTile } from './chat-ui/status-card';
import { useChoiceNavigation } from './chat-ui/use-choice-navigation';

const SEARCH_THRESHOLD = 5;
const COLLAPSED_COUNT = 4;

type PickerConnection = NonNullable<
  ConnectionPickerData['connections']
>[number];

const NO_CONNECTIONS: PickerConnection[] = [];
const NO_BREAK_SPACE = String.fromCharCode(160);

function connectionDetail({
  connection,
  status,
}: {
  connection: PickerConnection;
  status: AppConnectionStatus;
}): string | undefined {
  const detail = connection.project || undefined;
  if (isConnectionHealthy(status)) return detail;
  const state = statusWord(status);
  return detail ? [detail, '·', state].join(NO_BREAK_SPACE) : state;
}

function statusWord(status: AppConnectionStatus): string {
  return status === AppConnectionStatus.MISSING ? t('missing') : t('expired');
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
}: {
  connections: ConnectionPickerData['connections'];
  pieceName: string;
  enabled: boolean;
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
  }, [projectIdsKey, pieceName, enabled]);

  return { statuses, fullConnections: fullConnectionsRef.current, isLoading };
}

export function ConnectionPickerCard({
  picker,
  onResolve,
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
    isError,
    errorUpdateCount,
    isFetching: isRefetchingConnections,
    refetch: refetchConnections,
  } = useQuery({
    queryKey: ['chat-picker-connections', conversationId, pieceName],
    queryFn: async () => {
      const { connections, reconnectOnly } = await chatApi.getPickerConnections(
        {
          conversationId: conversationId!,
          pieceName,
        },
      );
      return {
        reconnectOnly,
        connections: connections.map((c) => ({
          ...c,
          status: c.status as AppConnectionStatus,
        })),
      };
    },
    enabled: shouldFetch,
    retry: 1,
  });
  const connectionsFailed =
    isError || (errorUpdateCount > 0 && !fetchedConnections);

  const resolvedConnections =
    picker.connections ?? fetchedConnections?.connections ?? NO_CONNECTIONS;
  const reconnectOnly = fetchedConnections?.reconnectOnly ?? false;
  const filteredPicker = useMemo(() => {
    if (!selectedProjectId)
      return { ...picker, connections: resolvedConnections };
    const filtered = resolvedConnections.filter(
      (c) => c.projectId === selectedProjectId,
    );
    return { ...picker, connections: filtered };
  }, [picker, resolvedConnections, selectedProjectId]);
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
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);

  const {
    statuses: liveStatuses,
    fullConnections,
    isLoading: isLoadingStatuses,
  } = useLiveConnections({
    connections: filteredPicker.connections,
    pieceName,
    enabled: isInteractive && !selectedConnection,
  });

  const statusOf = (conn: PickerConnection): AppConnectionStatus =>
    liveStatuses[conn.externalId] ?? conn.status;

  const healthyConnections = filteredPicker.connections.filter((c) =>
    isConnectionHealthy(statusOf(c)),
  );

  const defaultExternalId = useMemo(
    () =>
      pickDefaultConnectionExternalId({
        healthy: healthyConnections,
        updatedByExternalId: Object.fromEntries(
          healthyConnections.map((c) => [
            c.externalId,
            fullConnections[c.externalId]?.updated,
          ]),
        ),
      }),
    [healthyConnections, fullConnections],
  );

  const pickedStillHealthy = healthyConnections.some(
    (c) => c.externalId === userSelectedExternalId,
  );
  const chosenExternalId = userSelectedExternalId
    ? pickedStillHealthy
      ? userSelectedExternalId
      : null
    : defaultExternalId;

  const allConnections = filteredPicker.connections;
  const query = search.trim().toLowerCase();
  const searchable = allConnections.length > SEARCH_THRESHOLD;
  const collapsible = searchable && query === '';
  const matches = query
    ? allConnections.filter((c) =>
        `${c.label} ${c.project}`.toLowerCase().includes(query),
      )
    : allConnections;
  const selectedExternalId = matches.some(
    (c) => c.externalId === chosenExternalId,
  )
    ? chosenExternalId
    : null;

  const resolveWith = (conn: PickerConnection) => {
    setSelectedConnection(conn);
    onResolve({
      connectionExternalId: conn.externalId,
      projectId: conn.projectId,
      label: conn.label,
    });
  };

  const handleContinue = () => {
    if (isLoadingStatuses) return;
    const conn = filteredPicker.connections.find(
      (c) => c.externalId === selectedExternalId,
    );
    if (conn) resolveWith(conn);
  };

  const handleReconnect = (externalId: string) => {
    const fullConnection = fullConnections[externalId];
    if (!fullConnection) return;
    setReconnectProjectId(
      filteredPicker.connections.find((c) => c.externalId === externalId)
        ?.projectId ?? null,
    );
    setReconnectConnection(fullConnection);
    setConnectDialogOpen(true);
  };

  const handleNewConnection = () => {
    setReconnectProjectId(null);
    setReconnectConnection(null);
    setConnectDialogOpen(true);
  };

  const isRowDisabled = (conn: PickerConnection) =>
    reconnectOnly || !isConnectionHealthy(statusOf(conn));

  const selectedBeyondHead =
    collapsible && !expanded && selectedExternalId !== null
      ? matches.findIndex((c) => c.externalId === selectedExternalId) >=
        COLLAPSED_COUNT
      : false;
  const headRows = collapsible ? matches.slice(0, COLLAPSED_COUNT) : matches;
  const pinnedRow = selectedBeyondHead
    ? matches.find((c) => c.externalId === selectedExternalId)
    : undefined;
  const headWithPinned = pinnedRow ? [...headRows, pinnedRow] : headRows;
  const tailRows = collapsible
    ? matches
        .slice(COLLAPSED_COUNT)
        .filter((c) => c.externalId !== pinnedRow?.externalId)
    : [];
  const shownRows = expanded
    ? [...headWithPinned, ...tailRows]
    : headWithPinned;

  const navigation = useChoiceNavigation({
    ids: shownRows.map((c) => c.externalId),
    selectedIndex: shownRows.findIndex(
      (c) => c.externalId === selectedExternalId,
    ),
    isDisabled: (index) => isRowDisabled(shownRows[index]),
    onActivate: (index) =>
      setUserSelectedExternalId(shownRows[index].externalId),
    onSubmit: () => handleContinue(),
  });

  if (selectedConnection) {
    return (
      <SelectedState
        pieceName={pieceName}
        connection={selectedConnection}
        displayName={filteredPicker.displayName}
      />
    );
  }

  if (shouldFetch && isFetchingConnections && errorUpdateCount === 0) {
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

  const hasConnections = allConnections.length > 0;
  const { offersOtherAccounts, canContinue } = resolveConnectionCardState({
    reconnectOnly,
    connectionsFailed,
    healthyCount: healthyConnections.length,
  });
  const showsList =
    hasConnections && !(reconnectOnly && allConnections.length === 1);
  const singleReconnect =
    reconnectOnly && allConnections.length === 1 ? allConnections[0] : null;

  const header = resolveHeader();

  function resolveHeader(): HeaderContent {
    const name = filteredPicker.displayName;
    if (reconnectOnly) {
      return {
        title: t('Reconnect {name}', { name }),
        meta: (
          <span className="whitespace-normal">
            {hasConnections
              ? t('The connection needs a new sign-in')
              : t(
                  'The {name} account this agent uses is gone. Update the agent tools with a working account.',
                  { name },
                )}
          </span>
        ),
        trailing: singleReconnect && (
          <Button
            size="sm"
            className="px-3.5 font-medium"
            disabled={isPieceLoading || isLoadingStatuses}
            onClick={() => handleReconnect(singleReconnect.externalId)}
          >
            {t('Reconnect')}
          </Button>
        ),
      };
    }
    if (connectionsFailed) {
      return {
        title: t('Which {name} account?', { name }),
        meta: (
          <span className="whitespace-normal">
            {t('Could not load your accounts. Try again in a moment.')}
          </span>
        ),
        trailing: (
          <Button
            size="sm"
            variant="outline"
            className="px-3.5"
            disabled={isRefetchingConnections}
            onClick={() => void refetchConnections()}
          >
            {t('Try again')}
          </Button>
        ),
      };
    }
    if (!hasConnections) {
      return {
        title: t('Connect {name}', { name }),
        meta: (
          <span className="whitespace-normal">
            {t('No account connected yet')}
          </span>
        ),
        trailing: (
          <Button
            size="sm"
            className="px-3.5 font-medium"
            disabled={isPieceLoading}
            onClick={handleNewConnection}
          >
            {t('Connect')}
          </Button>
        ),
      };
    }
    return {
      title: t('Which {name} account?', { name }),
      meta: t('{count} connected', { count: allConnections.length }),
    };
  }

  const renderRow = (conn: PickerConnection, index: number) => {
    const status = statusOf(conn);
    const healthy = isConnectionHealthy(status);
    const disabled = isRowDisabled(conn);
    const detail = connectionDetail({ connection: conn, status });
    return (
      <ChoiceActionRow
        key={conn.externalId}
        ref={navigation.register(conn.externalId)}
        kind="radio"
        selected={!disabled && conn.externalId === selectedExternalId}
        disabled={disabled}
        label={conn.label}
        description={detail}
        ariaLabel={healthy ? undefined : `${conn.label}, ${statusWord(status)}`}
        tabIndex={navigation.tabIndexFor(index)}
        onSelect={() => setUserSelectedExternalId(conn.externalId)}
        onKeyDown={(e) => navigation.onKeyDown(index, e)}
        action={
          healthy && !reconnectOnly ? undefined : status ===
              AppConnectionStatus.MISSING && !reconnectOnly ? (
            <Button
              size="sm"
              variant="outline"
              className="px-3"
              aria-label={t('Connect {name}', { name: conn.label })}
              disabled={isPieceLoading}
              onClick={handleNewConnection}
            >
              {t('Connect')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="px-3"
              aria-label={t('Reconnect {name}', { name: conn.label })}
              disabled={isPieceLoading || isLoadingStatuses}
              onClick={() => handleReconnect(conn.externalId)}
            >
              {t('Reconnect')}
            </Button>
          )
        }
      />
    );
  };

  return (
    <>
      <AskCard>
        <StatusCardHeader
          tile={
            <StatusCardTile
              kind="app"
              summary={{
                logoUrl: pieceModel?.logoUrl,
                displayName: filteredPicker.displayName,
              }}
            />
          }
          title={header.title}
          meta={header.meta}
          trailing={header.trailing}
        />

        {showsList && searchable && (
          <PickerSearch
            value={search}
            placeholder={t('Search accounts')}
            onChange={setSearch}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                navigation.focusCurrent();
              } else if (e.key === 'Enter' && selectedExternalId) {
                e.preventDefault();
                handleContinue();
              }
            }}
          />
        )}

        {showsList && (
          <div className={cn('flex flex-col gap-1', searchable && 'min-h-75')}>
            <div
              role="radiogroup"
              aria-label={header.title}
              className={cn(
                'flex flex-col gap-1',
                searchable && 'max-h-80 flex-1 overflow-y-auto [&>*]:shrink-0',
              )}
            >
              {matches.length === 0 ? (
                <div className="flex min-h-24 flex-1 items-center justify-center text-sm text-gray-11">
                  {t('No accounts match "{query}"', { query: search.trim() })}
                </div>
              ) : (
                <>
                  {headWithPinned.map((conn, index) => renderRow(conn, index))}
                  <Collapsible open={expanded} className="contents">
                    <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none">
                      <div className="flex flex-col gap-1">
                        {tailRows.map((conn, index) =>
                          renderRow(conn, headWithPinned.length + index),
                        )}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </>
              )}
            </div>
            {collapsible && tailRows.length > 0 && (
              <PickerLink
                className="self-start"
                aria-expanded={expanded}
                onClick={() => setExpanded((open) => !open)}
              >
                {expanded
                  ? t('Show less')
                  : t('Show all {count}', { count: matches.length })}
              </PickerLink>
            )}
          </div>
        )}

        {hasConnections && !reconnectOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {offersOtherAccounts && (
              <PickerLink
                className="h-11"
                icon={<Plus aria-hidden className="size-4" />}
                disabled={isPieceLoading}
                onClick={handleNewConnection}
              >
                {t('Connect another account')}
              </PickerLink>
            )}
            <Button
              size="sm"
              className="ms-auto px-3.5 font-medium"
              disabled={
                !canContinue || !selectedExternalId || isLoadingStatuses
              }
              onClick={handleContinue}
            >
              {t('Use this account')}
            </Button>
          </div>
        )}
      </AskCard>

      {pieceModel && (
        <CreateOrEditConnectionDialog
          piece={pieceModel}
          open={connectDialogOpen}
          projectId={reconnectProjectId ?? selectedProjectId}
          setOpen={(open, createdConnection) => {
            setConnectDialogOpen(open);
            if (createdConnection) {
              void queryClient.invalidateQueries({
                queryKey: ['app-connections'],
              });
              const resolvedProjectId =
                selectedProjectId ?? authenticationSession.getProjectId() ?? '';
              resolveWith({
                label: createdConnection.displayName,
                project: '',
                externalId: createdConnection.externalId,
                projectId: resolvedProjectId,
                status: AppConnectionStatus.ACTIVE,
              });
            }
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
  isInteractive?: boolean;
  selectedProjectId?: string | null;
  selectedConnectionLabel?: string;
};

type HeaderContent = {
  title: string;
  meta: ReactNode;
  trailing?: ReactNode;
};
