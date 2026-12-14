import {
  ApResourceKind,
  Permission,
  deepEquals,
  isNil,
  prune,
} from '@activepieces/core-utils';
import {
  FlowAction,
  FlowActionType,
  FlowDraftUpdatedEvent,
  FlowRunStatus,
  FlowTrigger,
  FlowVersion,
  FlowVersionState,
  PopulatedFlow,
  flowStructureUtil,
  ResourceChangeOp,
  StepOutput,
  WebsocketClientEvent,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useReactFlow, useStoreApi, Viewport } from '@xyflow/react';
import { t } from 'i18next';
import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { usePrevious } from 'react-use';
import { useDebouncedCallback } from 'use-debounce';

import { useEmbedding } from '@/components/providers/embed-provider';
import { useSocket } from '@/components/providers/socket-provider';
import { internalErrorToast } from '@/components/ui/sonner';
import { aiHighlightKey } from '@/features/chat/lib/follow/ai-highlight-key';
import {
  followAlong,
  useFollowAlong,
} from '@/features/chat/lib/follow/follow-along';
import { aiHighlight } from '@/features/chat/lib/follow/use-ai-highlight';
import { appConnectionsQueries } from '@/features/connections';
import { flowRunsApi, flowRunUtils } from '@/features/flow-runs';
import { StepFailure } from '@/features/flow-runs/utils/flow-run-utils';
import { flowsApi } from '@/features/flows';
import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { editorSession } from '@/lib/editor-session';

import { useBuilderStateContext, useBuilderStore } from '../builder-hooks';
import { textMentionUtils } from '../piece-properties/text-input-with-mentions/text-input-utils';
import { loopIterationUtils } from '../run-details/loop-iteration-utils';
import { PANELS_THE_USER_OPENED } from '../state/run-state';

import { flowCanvasConsts } from './utils/consts';

const useSetSocketListener = (refetchPiece: () => void) => {
  const socket = useSocket();
  const [run] = useBuilderStateContext((state) => [state.run]);
  useEffect(() => {
    socket.on(WebsocketClientEvent.REFRESH_PIECE, () => {
      refetchPiece();
    });
    return () => {
      socket.removeAllListeners(WebsocketClientEvent.REFRESH_PIECE);
    };
  }, [socket.id, run?.id]);
};

const useListenToExistingRun = () => {
  const [run, setRun, flowVersion] = useBuilderStateContext((state) => [
    state.run,
    state.setRun,
    state.flowVersion,
  ]);
  const location = useLocation();
  const inRunsPage = location.pathname?.includes('/runs');
  useQuery({
    queryKey: ['refetched-run', run?.id],
    queryFn: async () => {
      if (isNil(run)) {
        return null;
      }
      const flowRun = await flowRunsApi.getPopulated(run.id);
      setRun(flowRun, flowVersion);
      return flowRun;
    },
    enabled:
      !isNil(run) &&
      !isFlowRunStateTerminal({
        status: run.status,
        ignoreInternalError: false,
      }) &&
      inRunsPage,
    refetchInterval: 5000,
  });
};

const useShowBuilderIsSavingWarningBeforeLeaving = () => {
  const {
    embedState: { isEmbedded },
  } = useEmbedding();
  const isSaving = useBuilderStateContext((state) => state.saving);
  useEffect(() => {
    if (isEmbedded) {
      return;
    }
    const message = t(
      'Leaving this page while saving will discard your changes, are you sure you want to leave?',
    );
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSaving) {
        e.preventDefault();
        e.returnValue = message;
        return message;
      }
    };

    if (isSaving) {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isSaving, isEmbedded]);
};

const useFlushPendingEditsOnLeave = () => {
  const flushPendingEdits = useBuilderStateContext(
    (state) => state.flushPendingEdits,
  );
  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingEdits();
      }
    };
    document.addEventListener('visibilitychange', flushWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden);
      flushPendingEdits();
    };
  }, [flushPendingEdits]);
};

const useRefreshDraftAndMakeNewDraftEditable = () => {
  const store = useBuilderStore();
  const { checkAccess } = useAuthorization();
  const canEditFlow = checkAccess(Permission.WRITE_FLOW);
  return useCallback(async () => {
    const { flowVersion: versionBeforeRefresh, refreshDraft } =
      store.getState();
    const applied = await refreshDraft();
    const { flowVersion: versionAfterRefresh, setReadOnly } = store.getState();
    if (
      applied &&
      versionBeforeRefresh.state === FlowVersionState.LOCKED &&
      versionAfterRefresh.state === FlowVersionState.DRAFT
    ) {
      setReadOnly(!canEditFlow);
    }
    return applied;
  }, [store, canEditFlow]);
};

const useRefreshDraftOnPush = () => {
  const socket = useSocket();
  const store = useBuilderStore();
  const flowId = useBuilderStateContext((state) => state.flow.id);
  const refreshDraft = useRefreshDraftAndMakeNewDraftEditable();
  useEffect(() => {
    let mounted = true;
    const refreshAndFlash = () => {
      let beforeApply: FlowSnapshot | null = null;
      const stopWatching = store.subscribe((state, previous) => {
        if (
          state.flow !== previous.flow ||
          state.flowVersion !== previous.flowVersion
        ) {
          beforeApply = {
            flow: previous.flow,
            flowVersion: previous.flowVersion,
          };
        }
      });
      refreshDraft()
        .then((applied) => {
          if (!mounted || !applied || beforeApply === null) return;
          const { flow, flowVersion } = store.getState();
          followAlong.flashWhenFollowed({
            resource: { kind: ApResourceKind.FLOW, id: flowId },
            keys: changedFlowParts({
              before: beforeApply,
              after: { flow, flowVersion },
            }),
          });
        })
        .catch(() => undefined)
        .finally(stopWatching);
    };
    const refreshOnPush = (event: FlowDraftUpdatedEvent) => {
      if (
        event.flowId === flowId &&
        event.op === ResourceChangeOp.UPDATE &&
        event.editorSessionId !== editorSession.getId()
      ) {
        refreshAndFlash();
      }
    };
    socket.on(WebsocketClientEvent.FLOW_DRAFT_UPDATED, refreshOnPush);
    return () => {
      mounted = false;
      socket.off(WebsocketClientEvent.FLOW_DRAFT_UPDATED, refreshOnPush);
    };
  }, [socket, store, flowId, refreshDraft]);
};

function changedFlowParts({
  before,
  after,
}: {
  before: FlowSnapshot;
  after: FlowSnapshot;
}): string[] {
  const placesBefore = stepPlaces(before.flowVersion.trigger);
  const placesAfter = stepPlaces(after.flowVersion.trigger);
  const steps = flowStructureUtil
    .getAllSteps(after.flowVersion.trigger)
    .filter((step) => {
      const old = flowStructureUtil.getStep(
        step.name,
        before.flowVersion.trigger,
      );
      return (
        !old ||
        old.type !== step.type ||
        old.displayName !== step.displayName ||
        isSkipped(old) !== isSkipped(step) ||
        !deepEquals({ a: prune(old.settings), b: prune(step.settings) }) ||
        wasMoved({
          name: step.name,
          before: placesBefore,
          after: placesAfter,
        })
      );
    })
    .map((step) => aiHighlightKey.step(step.name));
  const renamed =
    before.flowVersion.displayName !== after.flowVersion.displayName;
  const statusChanged =
    before.flow.status !== after.flow.status ||
    before.flow.publishedVersionId !== after.flow.publishedVersionId;
  return [
    ...steps,
    ...(renamed ? [aiHighlightKey.flowName(after.flow.id)] : []),
    ...(statusChanged ? [aiHighlightKey.flowStatus(after.flow.id)] : []),
  ];
}

function isSkipped(step: FlowAction | FlowTrigger): boolean {
  return 'skip' in step && step.skip === true;
}

function stepPlaces(trigger: FlowTrigger): Map<string, StepPlace> {
  return new Map(chainPlaces({ first: trigger, container: 'root' }));
}

function chainPlaces({
  first,
  container,
}: {
  first: FlowAction | FlowTrigger | null | undefined;
  container: string;
}): [string, StepPlace][] {
  const chain = stepsInChain(first);
  const names = chain.map((step) => step.name);
  return chain.flatMap((step, index): [string, StepPlace][] => [
    [step.name, { container, chain: names, index }],
    ...childChains(step).flatMap(({ head, slot }) =>
      chainPlaces({ first: head, container: `${step.name}:${slot}` }),
    ),
  ]);
}

function stepsInChain(
  first: FlowAction | FlowTrigger | null | undefined,
): (FlowAction | FlowTrigger)[] {
  if (isNil(first)) return [];
  return [first, ...stepsInChain(first.nextAction)];
}

function childChains(
  step: FlowAction | FlowTrigger,
): { head: FlowAction | null | undefined; slot: string }[] {
  switch (step.type) {
    case FlowActionType.LOOP_ON_ITEMS:
    case FlowActionType.PROCESS_IN_BATCHES:
      return [{ head: step.firstLoopAction, slot: 'loop' }];
    case FlowActionType.ROUTER:
    case FlowActionType.AI_ROUTER:
      return step.children.map((head, index) => ({
        head,
        slot: `branch-${index}`,
      }));
    case FlowActionType.CODE:
    case FlowActionType.PIECE:
      return [
        { head: step.continueOnFailureBranches?.onSuccess, slot: 'success' },
        { head: step.continueOnFailureBranches?.onFailure, slot: 'failure' },
      ];
    default:
      return [];
  }
}

function wasMoved({
  name,
  before,
  after,
}: {
  name: string;
  before: Map<string, StepPlace>;
  after: Map<string, StepPlace>;
}): boolean {
  const old = before.get(name);
  const now = after.get(name);
  if (!old || !now) return false;
  if (old.container !== now.container) return true;
  const kept = new Set([...before.keys()].filter((key) => after.has(key)));
  const was = neighbours({ place: old, kept });
  const is = neighbours({ place: now, kept });
  return was.previous !== is.previous && was.next !== is.next;
}

function neighbours({ place, kept }: { place: StepPlace; kept: Set<string> }): {
  previous: string | null;
  next: string | null;
} {
  return {
    previous:
      place.chain
        .slice(0, place.index)
        .filter((name) => kept.has(name))
        .at(-1) ?? null,
    next:
      place.chain.slice(place.index + 1).find((name) => kept.has(name)) ?? null,
  };
}

const usePanToFlashedStep = () => {
  const revealStep = useRevealStep();
  const flashes = useFollowAlong((state) => state.flashes);
  const seen = useRef(flashes);
  useEffect(() => {
    const previous = seen.current;
    seen.current = flashes;
    const last = Object.entries(flashes)
      .filter(([key, token]) => previous[key] !== token)
      .map(([key]) => aiHighlightKey.stepOf(key))
      .filter((stepName) => stepName !== null)
      .at(-1);
    if (!last || isStepVisible(last) || !aiHighlight.claimScroll()) return;
    revealStep({ stepName: last, animate: true });
  }, [flashes, revealStep]);
};

function isStepVisible(stepName: string): boolean {
  const node = document.querySelector(
    `.react-flow__node[data-id="${CSS.escape(stepName)}"]`,
  );
  const pane = node?.closest('.react-flow');
  if (!node || !pane) return true;
  const rect = node.getBoundingClientRect();
  const view = pane.getBoundingClientRect();
  return (
    rect.top >= view.top &&
    rect.bottom <= view.bottom - 64 &&
    rect.left >= view.left &&
    rect.right <= view.right
  );
}

const PAN_DURATION_MS = 450;

type FlowSnapshot = {
  flow: PopulatedFlow;
  flowVersion: FlowVersion;
};

type StepPlace = { container: string; chain: string[]; index: number };

const useRefreshDraftOnReconnectAndReturn = () => {
  const socket = useSocket();
  const refreshDraft = useRefreshDraftAndMakeNewDraftEditable();
  useEffect(() => {
    const refreshOnConnect = () => {
      refreshDraft().catch(() => undefined);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshDraft().catch(() => undefined);
      }
    };
    socket.on('connect', refreshOnConnect);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    if (socket.connected) {
      refreshDraft().catch(() => undefined);
    }
    return () => {
      socket.off('connect', refreshOnConnect);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [socket, refreshDraft]);
};

export const useSwitchToDraft = () => {
  const [flowVersion, setVersion, clearRun, setFlow, abortTestRunSubscription] =
    useBuilderStateContext((state) => [
      state.flowVersion,
      state.setVersion,
      state.clearRun,
      state.setFlow,
      state.abortTestRunSubscription,
    ]);
  const { checkAccess } = useAuthorization();
  const userHasPermissionToEditFlow = checkAccess(Permission.WRITE_FLOW);

  const { mutate: switchToDraft, isPending: isSwitchingToDraftPending } =
    useMutation({
      mutationFn: async () => {
        const flow = await flowsApi.get(flowVersion.flowId);
        return flow;
      },
      onSuccess: (flow) => {
        setFlow(flow);
        setVersion(flow.version);
        clearRun(userHasPermissionToEditFlow);
        abortTestRunSubscription();
      },
      // surface the failure instead of silently keeping a stale draft, which
      // matters most on the lock take-over path where the refresh replaces a
      // full-page reload
      onError: () => internalErrorToast(),
    });
  return {
    switchToDraft,
    isSwitchingToDraftPending,
  };
};

const useIsFocusInsideListMapperModeInput = ({
  setIsFocusInsideListMapperModeInput,
  isFocusInsideListMapperModeInput,
}: {
  setIsFocusInsideListMapperModeInput: (
    isFocusInsideListMapperModeInput: boolean,
  ) => void;
  isFocusInsideListMapperModeInput: boolean;
}) => {
  useEffect(() => {
    const focusInListener = () => {
      const focusedElement = document.activeElement;
      const isFocusedInsideDataSelector =
        focusedElement instanceof HTMLElement &&
        textMentionUtils.isDataSelectorOrChildOfDataSelector(focusedElement);
      setIsFocusInsideListMapperModeInput(
        isActiveElementInsideListMapperModeInput() ||
          (isFocusedInsideDataSelector && isFocusInsideListMapperModeInput),
      );
    };
    document.addEventListener('focusin', focusInListener);
    return () => {
      document.removeEventListener('focusin', focusInListener);
    };
  }, [setIsFocusInsideListMapperModeInput, isFocusInsideListMapperModeInput]);
  useEffect(
    () => () =>
      setIsFocusInsideListMapperModeInput(
        isActiveElementInsideListMapperModeInput(),
      ),
    [setIsFocusInsideListMapperModeInput],
  );
};
export const useFocusOnStep = () => {
  const run = useBuilderStateContext((state) => state.run);
  const previousStatus = usePrevious(run?.status);
  const stepToFocus = flowRunUtils.findStepToFocus({
    status: previousStatus ?? FlowRunStatus.RUNNING,
    steps: run?.steps ?? {},
  });
  const store = useBuilderStore();
  const revealStep = useRevealStep();
  const focusStep = useDebouncedCallback(() => {
    const state = store.getState();
    const stepName = isNil(state.run)
      ? null
      : flowRunUtils.findStepToFocus({
          status: state.run.status,
          steps: state.run.steps ?? {},
        });
    if (state.userManuallySelectedStepDuringRun || isNil(stepName)) {
      return;
    }
    if (!PANELS_THE_USER_OPENED.includes(state.rightSidebar)) {
      state.selectStepByName(stepName, { fromAutoFocus: true });
    }
    revealStep({
      stepName,
      animate: true,
      zoomOutToFit: state.run?.status !== FlowRunStatus.RUNNING,
    });
  }, 500);

  useEffect(() => {
    focusStep();
  }, [stepToFocus, focusStep]);
};

const useRevealStep = () => {
  const { getNode, getViewport, setViewport } = useReactFlow();
  const flowStore = useStoreApi();
  const builderStore = useBuilderStore();
  return useCallback(
    ({
      stepName,
      animate,
      zoomOutToFit = false,
    }: {
      stepName: string;
      animate: boolean;
      zoomOutToFit?: boolean;
    }) =>
      afterLayoutSettles(() => {
        const node = getNode(stepName);
        if (!node) {
          return;
        }
        const { flowVersion, canvasOrientation, run } = builderStore.getState();
        const isHorizontal = canvasOrientation === 'horizontal';
        const stepSize = flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation];
        const loopCards = flowStructureUtil
          .getAllSteps(flowVersion.trigger)
          .filter(
            (step) =>
              !isNil(run) &&
              step.type === FlowActionType.LOOP_ON_ITEMS &&
              flowStructureUtil.isChildOf(step, stepName),
          )
          .flatMap((loop) => {
            const loopNode = getNode(loop.name);
            return loopNode
              ? [
                  loopIterationUtils.cardSpan({
                    x: loopNode.position.x,
                    width: loopNode.measured?.width ?? stepSize.width,
                    isHorizontal,
                  }),
                ]
              : [];
          });
        const { width, height, domNode } = flowStore.getState();
        const viewport = getViewport();
        const next = revealViewport({
          step: {
            left: node.position.x,
            top: node.position.y,
            width: node.measured?.width ?? stepSize.width,
            height: node.measured?.height ?? stepSize.height,
          },
          cardsLeft: Math.min(
            node.position.x,
            ...loopCards.map((card) => card.left),
          ),
          viewport,
          view: {
            left: stepsPanelInset({
              pane: domNode,
              stepTop: node.position.y * viewport.zoom + viewport.y,
            }),
            width,
            height,
          },
          zoomOutToFit: zoomOutToFit && !isNil(run),
        });
        if (next) {
          setViewport(next, {
            duration:
              animate && !chatLayoutUtils.prefersReducedMotion()
                ? PAN_DURATION_MS
                : 0,
          });
        }
      }),
    [getNode, getViewport, setViewport, flowStore, builderStore],
  );
};

const useShowFailure = () => {
  const builderStore = useBuilderStore();
  const revealStep = useRevealStep();
  return useCallback(
    ({
      failure,
      steps,
    }: {
      failure: StepFailure;
      steps: Record<string, StepOutput>;
    }) => {
      const shown = builderStore
        .getState()
        .showFailure({ failure, steps, fromAutoFocus: false });
      if (shown) {
        revealStep({ stepName: failure.stepName, animate: true });
      }
    },
    [builderStore, revealStep],
  );
};

function revealViewport({
  step,
  cardsLeft,
  viewport,
  view,
  zoomOutToFit,
}: {
  step: { left: number; top: number; width: number; height: number };
  cardsLeft: number;
  viewport: Viewport;
  view: { left: number; width: number; height: number };
  zoomOutToFit: boolean;
}): Viewport | null {
  const viewWidth = view.width - view.left;
  const zoom = zoomOutToFit
    ? Math.max(
        MIN_ZOOM_TO_FIT,
        Math.min(
          viewport.zoom,
          (viewWidth - 2 * SIDE_MARGIN) / (step.left + step.width - cardsLeft),
        ),
      )
    : viewport.zoom;
  const x = viewport.x + step.left * (viewport.zoom - zoom);
  const y = viewport.y + step.top * (viewport.zoom - zoom);
  const stepLeft = step.left * zoom + x - view.left;
  const stepWidth = step.width * zoom;
  const contentLeft = cardsLeft * zoom + x - view.left;
  const contentWidth = stepLeft + stepWidth - contentLeft;
  const fitsWithCards = contentWidth <= viewWidth - 2 * SIDE_MARGIN;
  const deltaX = fitsWithCards
    ? distanceIntoView({
        start: contentLeft,
        size: contentWidth,
        viewSize: viewWidth,
        margin: SIDE_MARGIN,
      })
    : distanceIntoView({
        start: stepLeft,
        size: stepWidth,
        viewSize: viewWidth,
        margin: SIDE_MARGIN,
      });
  const deltaY = distanceIntoView({
    start: step.top * zoom + y,
    size: step.height * zoom,
    viewSize: view.height,
    margin: VERTICAL_MARGIN,
  });
  if (deltaX === 0 && deltaY === 0 && zoom === viewport.zoom) {
    return null;
  }
  return { x: x + deltaX, y: y + deltaY, zoom };
}

function stepsPanelInset({
  pane,
  stepTop,
}: {
  pane: HTMLDivElement | null;
  stepTop: number;
}): number {
  const panel = document.querySelector('[data-run-steps-panel]');
  if (!pane || !panel) {
    return 0;
  }
  const paneRect = pane.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  if (stepTop > panelRect.bottom - paneRect.top) {
    return 0;
  }
  return Math.max(0, panelRect.right - paneRect.left);
}

function afterLayoutSettles(callback: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

function distanceIntoView({
  start,
  size,
  viewSize,
  margin,
}: {
  start: number;
  size: number;
  viewSize: number;
  margin: number;
}): number {
  if (start < margin) {
    return margin - start;
  }
  const end = start + size;
  if (end > viewSize - margin) {
    return Math.max(viewSize - margin - end, margin - start);
  }
  return 0;
}

const SIDE_MARGIN = 32;
const MIN_ZOOM_TO_FIT = 0.6;
const VERTICAL_MARGIN = 100;

export const useResizeCanvas = (
  containerRef: React.RefObject<HTMLDivElement | null>,
  setHasCanvasBeenInitialised: (hasCanvasBeenInitialised: boolean) => void,
) => {
  const containerSizeRef = useRef({
    width: 0,
    height: 0,
  });
  const { getViewport, setViewport } = useReactFlow();

  useEffect(() => {
    if (!containerRef.current) return;
    const resizeObserver = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setHasCanvasBeenInitialised(true);
      const { x, y, zoom } = getViewport();
      if (containerRef.current && width !== containerSizeRef.current.width) {
        const newX = x + (width - containerSizeRef.current.width) / 2;
        setViewport({ x: newX, y, zoom });
      }
      containerSizeRef.current = {
        width,
        height,
      };
    });
    resizeObserver.observe(containerRef.current);
    return () => {
      resizeObserver.disconnect();
    };
  }, [setViewport, getViewport]);
};

function isActiveElementInsideListMapperModeInput(): boolean {
  const focusedElement = document.activeElement;
  return (
    focusedElement instanceof HTMLElement &&
    textMentionUtils.isInsideListMapperModeInput(focusedElement)
  );
}

const useFlowConnections = () => {
  const [flowVersion] = useBuilderStateContext((state) => [state.flowVersion]);
  const projectId = authenticationSession.getProjectId()!;
  const {
    data: connections,
    isLoading,
    isError,
    refetch,
  } = appConnectionsQueries.useAppConnections({
    request: { projectId, limit: 1000 },
    extraKeys: [projectId],
    staleTime: 0,
  });
  const stepConnectionExternalIds = flowStructureUtil
    .getAllSteps(flowVersion.trigger)
    .map((step) => flowStructureUtil.extractStepConnectionIds(step));
  const projectConnections = connections?.data ?? [];
  const flowConnections = projectConnections
    .map((connection) => ({
      connection,
      stepCount: stepConnectionExternalIds.filter((connectionExternalIds) =>
        connectionExternalIds.includes(connection.externalId),
      ).length,
    }))
    .filter(({ stepCount }) => stepCount > 0);
  return { flowConnections, projectConnections, isLoading, isError, refetch };
};

export const flowCanvasHooks = {
  useSetSocketListener,
  useShowBuilderIsSavingWarningBeforeLeaving,
  useFlushPendingEditsOnLeave,
  useRefreshDraftAndMakeNewDraftEditable,
  useRefreshDraftOnPush,
  useRefreshDraftOnReconnectAndReturn,
  useIsFocusInsideListMapperModeInput,
  useFocusOnStep,
  usePanToFlashedStep,
  useRevealStep,
  useShowFailure,
  useResizeCanvas,
  useSwitchToDraft,
  useListenToExistingRun,
  useFlowConnections,
};
