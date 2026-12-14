import {
  FlowActionType,
  flowStructureUtil,
  StepOutput,
} from '@activepieces/shared';
import { useReactFlow, useStoreApi, Viewport } from '@xyflow/react';
import { useCallback } from 'react';

import { StepFailure } from '@/features/flow-runs/utils/flow-run-utils';

import { useBuilderStore } from '../builder-hooks';
import { loopIterationUtils } from '../run-details/loop-iteration-utils';

import { flowCanvasConsts } from './utils/consts';

const useRevealStep = () => {
  const { getNode, getViewport, setViewport } = useReactFlow();
  const flowStore = useStoreApi();
  const builderStore = useBuilderStore();
  return useCallback(
    ({ stepName, animate }: { stepName: string; animate: boolean }) => {
      const node = getNode(stepName);
      if (!node) {
        return;
      }
      const { flowVersion, canvasOrientation } = builderStore.getState();
      const isHorizontal = canvasOrientation === 'horizontal';
      const stepSize = flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation];
      const loopCards = flowStructureUtil
        .getAllSteps(flowVersion.trigger)
        .filter(
          (step) =>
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
      const { width, height } = flowStore.getState();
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
        view: { width, height },
      });
      if (next) {
        setViewport(next, { duration: animate ? PAN_DURATION_MS : 0 });
      }
    },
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
}: {
  step: { left: number; top: number; width: number; height: number };
  cardsLeft: number;
  viewport: Viewport;
  view: { width: number; height: number };
}): Viewport | null {
  const { zoom } = viewport;
  const stepLeft = step.left * zoom + viewport.x;
  const stepWidth = step.width * zoom;
  const contentLeft = cardsLeft * zoom + viewport.x;
  const contentWidth = stepLeft + stepWidth - contentLeft;
  const fitsWithCards = contentWidth <= view.width - 2 * SIDE_MARGIN;
  const deltaX = fitsWithCards
    ? distanceIntoView({
        start: contentLeft,
        size: contentWidth,
        viewSize: view.width,
        margin: SIDE_MARGIN,
      })
    : distanceIntoView({
        start: stepLeft,
        size: stepWidth,
        viewSize: view.width,
        margin: SIDE_MARGIN,
      });
  const deltaY = distanceIntoView({
    start: step.top * zoom + viewport.y,
    size: step.height * zoom,
    viewSize: view.height,
    margin: VERTICAL_MARGIN,
  });
  if (deltaX === 0 && deltaY === 0) {
    return null;
  }
  return { x: viewport.x + deltaX, y: viewport.y + deltaY, zoom };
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
const VERTICAL_MARGIN = 100;
const PAN_DURATION_MS = 300;

export { useRevealStep, useShowFailure };
