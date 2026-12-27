import {
  ApEdition,
  ApFlagId,
  BrowserController,
  BrowserSessionState,
  BrowserSessionStatus,
  BrowserViewerMode,
  ConnectBrowserProviderRequest,
  MintBrowserViewerResponse,
  UpdateBrowserConnectionSettingsRequest,
} from '@activepieces/shared';
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { browserApi, BrowserConnectionScopeKind } from '../api/browser-api';
import { browserUtils } from '../lib/browser-utils';

export const browserKeys = {
  connection: ({ scope }: { scope: BrowserConnectionScopeKind }) =>
    ['browser-connection', scope] as const,
  session: ({ conversationId }: { conversationId: string | null }) =>
    ['browser-session', conversationId] as const,
  flowRun: ({ flowRunId }: { flowRunId: string | null }) =>
    ['browser-flow-run', flowRunId] as const,
  viewer: ({
    conversationId,
    controller,
    sessionKey,
  }: {
    conversationId: string;
    controller: BrowserController;
    sessionKey: string;
  }) => ['browser-viewer', conversationId, controller, sessionKey] as const,
};

export const browserHooks = {
  useAvailable: (): boolean => {
    const { platform } = platformHooks.useCurrentPlatform();
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
    return platform.plan.agentsEnabled && edition !== ApEdition.COMMUNITY;
  },
};

export const browserQueries = {
  useConnection: ({
    scope,
    enabled,
  }: {
    scope: BrowserConnectionScopeKind;
    enabled: boolean;
  }) => {
    const available = browserHooks.useAvailable();
    return useQuery({
      queryKey: browserKeys.connection({ scope }),
      queryFn: () => browserApi.getConnection({ scope }),
      enabled: enabled && available,
    });
  },
  useSessionStatus: ({
    conversationId,
    isStreaming,
    hasBrowserActivity,
  }: {
    conversationId: string | null;
    isStreaming: boolean;
    hasBrowserActivity: boolean;
  }) => {
    const available = browserHooks.useAvailable();
    return useQuery({
      queryKey: browserKeys.session({ conversationId }),
      queryFn: () =>
        browserApi.getSession({ conversationId: conversationId ?? '' }),
      enabled: conversationId !== null && available,
      retry: false,
      refetchInterval: (query) =>
        browserUtils.sessionPollMs({
          isStreaming,
          hasBrowserActivity,
          state: query.state.data?.state,
        }),
    });
  },
  useFlowRunBrowser: ({
    flowRunId,
    enabled,
    runInProgress,
  }: {
    flowRunId: string | null;
    enabled: boolean;
    runInProgress: boolean;
  }) => {
    const available = browserHooks.useAvailable();
    return useQuery({
      queryKey: browserKeys.flowRun({ flowRunId }),
      queryFn: () =>
        browserApi.getFlowRunBrowser({ flowRunId: flowRunId ?? '' }),
      enabled: flowRunId !== null && enabled && available,
      retry: false,
      refetchInterval: (query) =>
        runInProgress ||
        query.state.data?.status.state === BrowserSessionState.RUNNING
          ? FLOW_RUN_POLL_MS
          : false,
    });
  },
  useViewer: ({
    conversationId,
    status,
    enabled,
  }: {
    conversationId: string;
    status: RunningBrowserSession;
    enabled: boolean;
  }) => {
    const queryClient = useQueryClient();
    const canMint =
      status.controller === BrowserController.USER || status.readOnlyPreview;
    return useQuery({
      queryKey: browserKeys.viewer({
        conversationId,
        controller: status.controller,
        sessionKey: status.maxDeadline,
      }),
      queryFn: () =>
        serializeMint({
          conversationId,
          fn: async () => {
            const fresh = await browserApi.getSession({ conversationId });
            queryClient.setQueryData(
              browserKeys.session({ conversationId }),
              fresh,
            );
            const stillCurrent =
              fresh.state === BrowserSessionState.RUNNING &&
              fresh.controller === status.controller &&
              fresh.maxDeadline === status.maxDeadline;
            if (!stillCurrent) return null;
            const viewer = await browserApi.mintViewer({
              conversationId,
              mode: viewerModeFor({ controller: fresh.controller }),
            });
            removeOtherViewers({
              queryClient,
              conversationId,
              keep: {
                controller: viewer.controller,
                sessionKey: fresh.maxDeadline,
              },
            });
            return viewer;
          },
        }),
      enabled: enabled && canMint,
      retry: false,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: (query) =>
        !query.state.data ||
        browserUtils.isExpired({ expiresAt: query.state.data.expiresAt }),
      refetchInterval: (query) =>
        browserUtils.msUntilRefresh({ expiresAt: query.state.data?.expiresAt }),
    });
  },
};

export const browserMutations = {
  useConnect: ({ scope }: { scope: BrowserConnectionScopeKind }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({
        request,
        force,
      }: {
        request: ConnectBrowserProviderRequest;
        force: boolean;
      }) => browserApi.connect({ scope, request, force }),
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: browserKeys.connection({ scope }),
        }),
    });
  },
  useUpdateSettings: ({ scope }: { scope: BrowserConnectionScopeKind }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: UpdateBrowserConnectionSettingsRequest) =>
        browserApi.updateSettings({ scope, request }),
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: browserKeys.connection({ scope }),
        }),
    });
  },
  useDisconnect: ({ scope }: { scope: BrowserConnectionScopeKind }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ force }: { force: boolean }) =>
        browserApi.disconnect({ scope, force }),
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: browserKeys.connection({ scope }),
        }),
    });
  },
  useSwitchController: ({ conversationId }: { conversationId: string }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ mode }: { mode: BrowserViewerMode }) =>
        serializeMint({
          conversationId,
          fn: () => browserApi.mintViewer({ conversationId, mode }),
        }),
      onSuccess: (viewer: MintBrowserViewerResponse) => {
        const session = queryClient.getQueryData<BrowserSessionStatus>(
          browserKeys.session({ conversationId }),
        );
        const sessionKey =
          session?.state === BrowserSessionState.RUNNING
            ? session.maxDeadline
            : null;
        removeOtherViewers({
          queryClient,
          conversationId,
          keep:
            sessionKey === null
              ? null
              : { controller: viewer.controller, sessionKey },
        });
        if (sessionKey !== null) {
          queryClient.setQueryData(
            browserKeys.viewer({
              conversationId,
              controller: viewer.controller,
              sessionKey,
            }),
            viewer,
          );
        }
        return queryClient.invalidateQueries({
          queryKey: browserKeys.session({ conversationId }),
        });
      },
    });
  },
  useCloseSession: ({ conversationId }: { conversationId: string }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: () => browserApi.closeSession({ conversationId }),
      onSuccess: () => {
        queryClient.removeQueries({
          queryKey: ['browser-viewer', conversationId],
        });
        return queryClient.invalidateQueries({
          queryKey: browserKeys.session({ conversationId }),
        });
      },
    });
  },
};

function removeOtherViewers({
  queryClient,
  conversationId,
  keep,
}: {
  queryClient: QueryClient;
  conversationId: string;
  keep: { controller: BrowserController; sessionKey: string } | null;
}): void {
  queryClient.removeQueries({
    queryKey: ['browser-viewer', conversationId],
    predicate: (query) =>
      keep === null ||
      query.queryKey[2] !== keep.controller ||
      query.queryKey[3] !== keep.sessionKey,
  });
}

function serializeMint<T>({
  conversationId,
  fn,
}: {
  conversationId: string;
  fn: () => Promise<T>;
}): Promise<T> {
  const previous = mintQueues.get(conversationId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(fn);
  mintQueues.set(
    conversationId,
    next.catch(() => undefined),
  );
  return next;
}

function viewerModeFor({
  controller,
}: {
  controller: BrowserController;
}): BrowserViewerMode {
  return controller === BrowserController.USER
    ? BrowserViewerMode.INTERACTIVE
    : BrowserViewerMode.READ_ONLY;
}

const mintQueues = new Map<string, Promise<unknown>>();
const FLOW_RUN_POLL_MS = 2_000;

export type RunningBrowserSession = Extract<
  BrowserSessionStatus,
  { state: BrowserSessionState.RUNNING }
>;
