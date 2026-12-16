import { ApResourceKind } from '@activepieces/core-utils';
import {
  FlowActionType,
  FlowOperationType,
  FlowTriggerType,
  Step,
  flowStructureUtil,
} from '@activepieces/shared';
import { useDraggable } from '@dnd-kit/core';
import { Handle, NodeProps, Position } from '@xyflow/react';
import React, { useMemo } from 'react';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { PieceSelector } from '@/app/builder/pieces-selector';
import { LoopIterationInput } from '@/app/builder/run-details/loop-iteration-input';
import { RightSideBarType } from '@/app/builder/types';
import { aiHighlightKey } from '@/features/chat/lib/follow/ai-highlight-key';
import { useAiHighlight } from '@/features/chat/lib/follow/use-ai-highlight';
import { stepsHooks } from '@/features/pieces';
import { cn } from '@/lib/utils';

import { flowCanvasConsts } from '../../utils/consts';
import { flowCanvasUtils } from '../../utils/flow-canvas-utils';
import { ApStepNode } from '../../utils/types';

import { StepNodeChevron } from './step-node-chevron';
import { StepNodeDisplayName } from './step-node-display-name';
import { StepNodeLogo } from './step-node-logo';
import { ApStepNodeSkippedStatus } from './step-node-skipped-status';
import { ApStepNodeStatusInDraft } from './step-node-status-in-draft';
import { ApStepNodeStatusInRun } from './step-node-status-in-run';
import { StepNodeVersionDot } from './step-node-version-dot';
import { TriggerWidget } from './trigger-widget';

const ApStepCanvasNode = React.memo(
  ({ data: { step } }: NodeProps & Omit<ApStepNode, 'position'>) => {
    const [
      selectStepByName,
      isSelected,
      isDragging,
      readonly,
      flowVersion,
      setSelectedBranchIndex,
      isPieceSelectorOpened,
      setOpenedPieceSelectorStepNameOrAddButtonId,
      isRightSidebarOpen,
      canvasOrientation,
    ] = useBuilderStateContext((state) => [
      state.selectStepByName,
      state.selectedStep === step.name,
      state.activeDraggingStep === step.name,
      state.readonly,
      state.flowVersion,
      state.setSelectedBranchIndex,
      state.openedPieceSelectorStepNameOrAddButtonId === step.name,
      state.setOpenedPieceSelectorStepNameOrAddButtonId,
      state.rightSidebar !== RightSideBarType.NONE,
      state.canvasOrientation,
    ]);
    const isHorizontal = canvasOrientation === 'horizontal';
    useAiHighlight({
      resource: { kind: ApResourceKind.FLOW, id: flowVersion.flowId },
      key: aiHighlightKey.step(step.name),
    });
    const { stepMetadata } = stepsHooks.useStepMetadata({
      step,
    });
    const stepIndex = useMemo(
      () => flowStructureUtil.getStepNumber(flowVersion.trigger, step.name),
      [step, flowVersion],
    );
    const isTrigger = flowStructureUtil.isTrigger(step.type);
    const isSkipped = flowStructureUtil.isSkipped({
      stepName: step.name,
      trigger: flowVersion.trigger,
    });
    const stepDisplayName = flowCanvasUtils.getStepDisplayName(step);
    const chevronClickOverride =
      step.type === FlowTriggerType.EMPTY
        ? () => setOpenedPieceSelectorStepNameOrAddButtonId(step.name)
        : undefined;

    const {
      attributes: { 'aria-disabled': _ariaDisabled, ...attributes },
      listeners,
      setNodeRef,
    } = useDraggable({
      id: step.name,
      disabled: isTrigger || readonly,
      data: {
        type: flowCanvasConsts.DRAGGED_STEP_TAG,
      },
    });

    const handleStepClick = (
      e: React.MouseEvent<HTMLDivElement, MouseEvent>,
      stopPropagation = true,
    ) => {
      selectStepByName(step.name);
      setSelectedBranchIndex(null);
      if (stopPropagation) {
        e.stopPropagation();
      }
    };
    const handleContextMenu = (
      e: React.MouseEvent<HTMLDivElement, MouseEvent>,
    ) => {
      handleStepClick(e, false);
      setOpenedPieceSelectorStepNameOrAddButtonId(null);
      if (isRightSidebarOpen || !e.nativeEvent.isTrusted) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      const rect = target.getBoundingClientRect();

      // we need to delay the context menu to ensure the right sidebar is opened first
      const relativeX = e.clientX - rect.left;
      const relativeY = e.clientY - rect.top;

      setTimeout(() => {
        const currentRect = target.getBoundingClientRect();
        const screenX = currentRect.left + relativeX;
        const screenY = currentRect.top + relativeY;
        const contextMenuEvent = new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: screenX,
          clientY: screenY,
          button: 2,
          buttons: 2,
        });
        target.dispatchEvent(contextMenuEvent);
      }, flowCanvasConsts.SIDEBAR_ANIMATION_DURATION + 50);
    };

    const stepNodeDivAttributes = isPieceSelectorOpened ? {} : attributes;
    const stepNodeDivListeners = isPieceSelectorOpened ? {} : listeners;

    return (
      <div
        {...{
          [`data-${flowCanvasConsts.STEP_CONTEXT_MENU_ATTRIBUTE}`]: step.name,
        }}
        data-ai-field={aiHighlightKey.step(step.name)}
        data-ai-scroll="canvas"
        style={{
          height: `${flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation].height}px`,
          width: `${flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation].width}px`,
          maxWidth: `${flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation].width}px`,
        }}
        onContextMenu={(e) => handleContextMenu(e)}
        className={cn(
          'transition-all rounded-md border border-solid border-gray-6 relative overflow-visible  group',
          {
            'border-accent-9': isSelected,
            'bg-gray-1': !isDragging,
            'border-none': isDragging,
            'shadow-none': isDragging,
            'bg-gray-4': isSkipped,
            'rounded-tl-none': isTrigger && !isHorizontal,
            'hover:border-gray-8': !isSelected,
          },
        )}
        onClick={(e) => handleStepClick(e)}
        key={step.name}
        ref={isPieceSelectorOpened ? null : setNodeRef}
        {...stepNodeDivAttributes}
        {...stepNodeDivListeners}
      >
        {isTrigger && <TriggerWidget isSelected={isSelected} />}
        {step.type === FlowActionType.LOOP_ON_ITEMS && (
          <LoopIterationInput stepName={step.name} />
        )}
        <ApStepNodeStatusInRun stepName={step.name} stepType={step.type} />
        <ApStepNodeSkippedStatus stepName={step.name} />
        <ApStepNodeStatusInDraft stepName={step.name} />
        <div
          className={cn('h-full w-full', {
            'px-3 overflow-hidden': !isHorizontal,
          })}
        >
          {!isDragging && (
            <PieceSelector
              operation={{
                type: getPieceSelectorOperationType(step),
                stepName: step.name,
              }}
              id={step.name}
              openSelectorOnClick={false}
              stepToReplacePieceDisplayName={stepMetadata?.displayName}
            >
              {isHorizontal ? (
                <div
                  className="flex items-center justify-center h-full w-full"
                  onClick={(e) => handleStepClick(e)}
                >
                  <StepNodeLogo
                    isSkipped={isSkipped}
                    logoUrl={stepMetadata?.logoUrl ?? ''}
                    displayName={stepMetadata?.displayName ?? ''}
                  >
                    <StepNodeVersionDot
                      step={step}
                      pieceDisplayName={stepMetadata?.displayName ?? ''}
                    />
                  </StepNodeLogo>
                </div>
              ) : (
                <div
                  className="flex items-center justify-center h-full w-full gap-[10px]"
                  onClick={(e) => handleStepClick(e)}
                >
                  <StepNodeLogo
                    isSkipped={isSkipped}
                    logoUrl={stepMetadata?.logoUrl ?? ''}
                    displayName={stepMetadata?.displayName ?? ''}
                  >
                    <StepNodeVersionDot
                      step={step}
                      pieceDisplayName={stepMetadata?.displayName ?? ''}
                    />
                  </StepNodeLogo>
                  <StepNodeDisplayName
                    stepDisplayName={stepDisplayName}
                    stepIndex={stepIndex}
                    isSkipped={isSkipped}
                    pieceDisplayName={stepMetadata?.displayName ?? ''}
                    stepName={step.name}
                  />
                  {!readonly && (
                    <StepNodeChevron onClickOverride={chevronClickOverride} />
                  )}
                </div>
              )}
            </PieceSelector>
          )}
          {isHorizontal && (
            <div
              style={{
                width: `${flowCanvasConsts.HORIZONTAL_STEP_LABEL_WIDTH}px`,
              }}
              className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 flex justify-center pointer-events-none"
            >
              <div className="flex flex-col items-center min-w-0 pointer-events-auto">
                <StepNodeDisplayName
                  stepDisplayName={stepDisplayName}
                  stepIndex={stepIndex}
                  isSkipped={isSkipped}
                  pieceDisplayName={stepMetadata?.displayName ?? ''}
                  stepName={step.name}
                />
              </div>
            </div>
          )}
          {isHorizontal && !readonly && !isDragging && (
            <div className="absolute top-0 right-0  translate-x-[30px] z-10">
              <StepNodeChevron onClickOverride={chevronClickOverride} />
            </div>
          )}

          <Handle
            type="source"
            style={flowCanvasConsts.HANDLE_STYLING}
            position={isHorizontal ? Position.Right : Position.Bottom}
          />
          <Handle
            type="target"
            style={flowCanvasConsts.HANDLE_STYLING}
            position={isHorizontal ? Position.Left : Position.Top}
          />
        </div>
      </div>
    );
  },
);

ApStepCanvasNode.displayName = 'ApStepCanvasNode';
export { ApStepCanvasNode };

function getPieceSelectorOperationType(step: Step) {
  if (flowStructureUtil.isTrigger(step.type)) {
    return FlowOperationType.UPDATE_TRIGGER;
  }
  return FlowOperationType.UPDATE_ACTION;
}
