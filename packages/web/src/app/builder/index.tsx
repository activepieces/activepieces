import { isNil, Permission } from '@activepieces/core-utils';
import {
  FlowActionType,
  FlowTriggerType,
  flowStructureUtil,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PanelImperativeHandle } from 'react-resizable-panels';
import { usePrevious } from 'react-use';

import {
  useBuilderStateContext,
  useBuilderStore,
} from '@/app/builder/builder-hooks';
import { DataSelector } from '@/app/builder/data-selector';
import { CanvasControls } from '@/app/builder/flow-canvas/canvas-controls';
import { RightSideBarType } from '@/app/builder/types';
import {
  RightColumnTabs,
  useSharedRightColumn,
} from '@/app/components/shell/right-column';
import { ChatDrawer } from '@/app/routes/chat/chat-drawer';
import { ResourceLockWidget } from '@/components/custom/resource-lock-widget';
import { ShowPoweredBy } from '@/components/custom/show-powered-by';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable-panel';
import { AssistantPanel } from '@/features/assistant/assistant-panel';
import { useOpenBuilder } from '@/features/chat/lib/page-context';
import { piecesHooks } from '@/features/pieces';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { useElementSize } from '@/hooks/use-element-size';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

import { BuilderHeader } from './builder-header/builder-header';
import { FlowCanvas } from './flow-canvas';
import { flowCanvasHooks } from './flow-canvas/hooks';
import { flowCanvasConsts } from './flow-canvas/utils/consts';
import { useFlowLock } from './flow-canvas/widgets/use-flow-lock';
import { HistoryPanel } from './history/history-panel';
import { RunSummaryPanel } from './run-view/run-summary-panel';
import { CursorPositionProvider } from './state/cursor-position-context';
import { StepSettingsPanel } from './step-settings/step-settings-panel';
const animateResizeClassName = `transition-all `;

const SPLIT_MODE_INITIAL_OPEN_SIZE_PX = 1000;
const SPLIT_MODE_SIDEBAR_SIZE_PX = 850;
const DEFAULT_SIDEBAR_SIZE = '25%';
const DEFAULT_MIN_SIZE = '400px';
const SPLIT_MODE_COLLAPSE_THRESHOLD_PX = 700;

const BuilderPage = () => {
  const { lockedBy, takeOver } = useFlowLock();
  const { platform } = platformHooks.useCurrentPlatform();
  const canEditFlow = useAuthorization().checkAccess(Permission.WRITE_FLOW);
  const isMobile = useIsMobile();
  const [
    rightSidebar,
    selectedStepName,
    removeAllStepTestsListeners,
    abortTestRunSubscription,
    selectedStep,
    stepDataPanelView,
    isStepDataPanelOpen,
    setStepDataPanelView,
    setStepDataPanelOpen,
  ] = useBuilderStateContext((state) => [
    state.rightSidebar === RightSideBarType.NONE && !isNil(state.run)
      ? RightSideBarType.RUN_SUMMARY
      : state.rightSidebar,
    state.selectedStep,
    state.removeAllStepTestsListeners,
    state.abortTestRunSubscription,
    flowStructureUtil.getStep(
      state.selectedStep ?? '',
      state.flowVersion.trigger,
    ),
    state.stepDataPanelView,
    state.isStepDataPanelOpen,
    state.setStepDataPanelView,
    state.setStepDataPanelOpen,
  ]);
  useEffect(() => {
    return () => {
      removeAllStepTestsListeners();
      abortTestRunSubscription();
    };
  }, [removeAllStepTestsListeners, abortTestRunSubscription]);
  useOpenBuilder(useBuilderStore());
  flowCanvasHooks.useShowBuilderIsSavingWarningBeforeLeaving();
  flowCanvasHooks.useFlushPendingEditsOnLeave();
  flowCanvasHooks.useRefreshDraftOnPush();
  flowCanvasHooks.useRefreshDraftOnReconnectAndReturn();
  const middlePanelRef = useRef<HTMLDivElement>(null);
  const middlePanelSize = useElementSize(middlePanelRef);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);
  useEffect(() => {
    const handlePointerUp = () => setIsDraggingHandle(false);
    window.addEventListener('pointerup', handlePointerUp);
    return () => window.removeEventListener('pointerup', handlePointerUp);
  }, []);
  const isSplitForPiece =
    rightSidebar === RightSideBarType.PIECE_SETTINGS &&
    stepDataPanelView === 'split' &&
    isStepDataPanelOpen;
  const prefersSplitLayout =
    rightSidebar === RightSideBarType.PIECE_SETTINGS &&
    stepDataPanelView === 'split';

  const rightHandleRef = useRef<PanelImperativeHandle>(null);
  const rightSidePanelRef = useRef<HTMLDivElement>(null);
  const previousRightSidebar = usePrevious(rightSidebar);
  const rightColumn = useSharedRightColumn(
    rightSidebar !== RightSideBarType.NONE,
  );

  useLayoutEffect(() => {
    const handle = rightHandleRef.current;
    if (!handle) return;
    if (rightSidebar === RightSideBarType.NONE) {
      handle.resize('0%');
      return;
    }
    const isInitialOpen = previousRightSidebar === RightSideBarType.NONE;
    const targetSize = isMobile
      ? '100%'
      : prefersSplitLayout
      ? isInitialOpen
        ? SPLIT_MODE_INITIAL_OPEN_SIZE_PX
        : SPLIT_MODE_SIDEBAR_SIZE_PX
      : DEFAULT_SIDEBAR_SIZE;
    handle.resize(targetSize);
    const rafId = window.requestAnimationFrame(() => handle.resize(targetSize));
    return () => window.cancelAnimationFrame(rafId);
  }, [isMobile, prefersSplitLayout, previousRightSidebar, rightSidebar]);

  useEffect(() => {
    if (!isSplitForPiece || !isDraggingHandle) return;
    const el = rightSidePanelRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0 && width < SPLIT_MODE_COLLAPSE_THRESHOLD_PX) {
        setStepDataPanelView('drawer');
        setStepDataPanelOpen(false);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    isSplitForPiece,
    isDraggingHandle,
    setStepDataPanelView,
    setStepDataPanelOpen,
  ]);
  const {
    pieceModel,
    isLoading: pieceModelLoading,
    isNotFound: pieceModelNotFound,
    refetch: refetchPiece,
  } = piecesHooks.usePieceModelForStepSettings({
    name: selectedStep?.settings.pieceName,
    version: selectedStep?.settings.pieceVersion,
    enabled:
      selectedStep?.type === FlowActionType.PIECE ||
      selectedStep?.type === FlowTriggerType.PIECE,
  });
  flowCanvasHooks.useSetSocketListener(refetchPiece);
  flowCanvasHooks.useListenToExistingRun();

  const [hasCanvasBeenInitialised, setHasCanvasBeenInitialised] =
    useState(false);

  const lockCard =
    lockedBy && canEditFlow ? (
      <ResourceLockWidget
        lockedBy={lockedBy}
        takeOver={takeOver}
        className="pointer-events-auto"
      />
    ) : null;

  return (
    <div className="flex h-full w-full flex-col relative max-h-[100vh]">
      <div className="z-40">
        <BuilderHeader lockedBy={lockedBy} />
      </div>
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize="100%" id="flow-canvas">
          <div ref={middlePanelRef} className="relative h-full w-full">
            <CursorPositionProvider>
              <FlowCanvas
                setHasCanvasBeenInitialised={setHasCanvasBeenInitialised}
              ></FlowCanvas>
            </CursorPositionProvider>

            {middlePanelRef.current &&
              middlePanelRef.current.clientWidth > 0 && (
                <CanvasControls
                  canvasHeight={middlePanelRef.current?.clientHeight ?? 0}
                  canvasWidth={middlePanelRef.current?.clientWidth ?? 0}
                  hasCanvasBeenInitialised={hasCanvasBeenInitialised}
                  selectedStep={selectedStepName}
                ></CanvasControls>
              )}

            {lockCard && !isMobile && (
              <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center px-3">
                {lockCard}
              </div>
            )}
            {platform?.plan.showPoweredBy && (
              <div className="pointer-events-none absolute right-3 top-3 z-40">
                <ShowPoweredBy position="static" show={true} />
              </div>
            )}
            <DataSelector
              parentHeight={middlePanelSize.height}
              parentWidth={middlePanelSize.width}
            ></DataSelector>
          </div>
        </ResizablePanel>

        <ResizableHandle
          disabled={rightSidebar === RightSideBarType.NONE || isMobile}
          withHandle={rightSidebar !== RightSideBarType.NONE && !isMobile}
          onPointerDown={() => setIsDraggingHandle(true)}
          onPointerUp={() => setIsDraggingHandle(false)}
          onPointerCancel={() => setIsDraggingHandle(false)}
          className={
            rightSidebar === RightSideBarType.NONE ? 'bg-transparent' : ''
          }
        />

        <ResizablePanel
          panelRef={rightHandleRef}
          id="right-sidebar"
          collapsedSize="0%"
          defaultSize="0%"
          minSize={
            rightSidebar === RightSideBarType.NONE
              ? '0%'
              : isMobile
              ? '100%'
              : DEFAULT_MIN_SIZE
          }
          maxSize={
            rightSidebar === RightSideBarType.NONE
              ? '0%'
              : isMobile
              ? '100%'
              : prefersSplitLayout
              ? '95%'
              : '60%'
          }
          className={cn('min-w-0 bg-gray-1 z-30', {
            [animateResizeClassName]: !isDraggingHandle,
          })}
          style={{
            transitionDuration: `${
              isDraggingHandle ? 0 : flowCanvasConsts.SIDEBAR_ANIMATION_DURATION
            }ms`,
          }}
        >
          <div ref={rightSidePanelRef} className="flex h-full w-full flex-col">
            {rightColumn.shared && (
              <RightColumnTabs label={rightColumnLabel(rightSidebar)} />
            )}
            <div
              className={cn(
                'relative min-h-0 flex-1',
                rightColumn.shared &&
                  rightColumn.tab === 'assistant' &&
                  'hidden',
              )}
            >
              <StepSettingsPanel
                pieceModel={pieceModel}
                pieceModelLoading={pieceModelLoading}
                pieceModelNotFound={pieceModelNotFound}
              />
              {(rightSidebar === RightSideBarType.RUNS ||
                rightSidebar === RightSideBarType.VERSIONS) && <HistoryPanel />}
              {rightSidebar === RightSideBarType.RUN_SUMMARY && (
                <RunSummaryPanel />
              )}
            </div>
            {rightColumn.shared && rightColumn.tab === 'assistant' && (
              <div className="min-h-0 flex-1">
                <AssistantPanel />
              </div>
            )}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>

      {lockCard && isMobile && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-50 flex justify-center px-3">
          {lockCard}
        </div>
      )}
      <ChatDrawer />
    </div>
  );
};

BuilderPage.displayName = 'BuilderPage';
function rightColumnLabel(type: RightSideBarType): string {
  switch (type) {
    case RightSideBarType.RUN_SUMMARY:
      return t('Run');
    case RightSideBarType.RUNS:
    case RightSideBarType.VERSIONS:
      return t('History');
    default:
      return t('Step');
  }
}

export { BuilderPage };

