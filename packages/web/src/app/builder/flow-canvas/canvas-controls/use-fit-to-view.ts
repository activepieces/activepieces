import { useReactFlow, useStoreApi } from '@xyflow/react';
import { useCallback, useEffect } from 'react';

import { useBuilderStateContext } from '../../builder-hooks';
import { flowCanvasHooks } from '../hooks';
import { flowCanvasConsts } from '../utils/consts';
import { flowCanvasUtils } from '../utils/flow-canvas-utils';
import { revealViewportUtils } from '../utils/reveal-viewport';
import { ApNode, CanvasOrientation } from '../utils/types';

const verticalPaddingOnFitView = 100;

const useFitToView = ({
  canvasWidth,
  canvasHeight,
  hasCanvasBeenInitialised,
  selectedStep,
}: {
  canvasWidth: number;
  canvasHeight: number;
  hasCanvasBeenInitialised: boolean;
  selectedStep: string | null;
}) => {
  const { setViewport, getNodes } = useReactFlow();
  const flowStore = useStoreApi();
  const revealStep = flowCanvasHooks.useRevealStep();
  const [canvasOrientation, isRunStepsPanelShown] = useBuilderStateContext(
    (state) => [state.canvasOrientation, state.isRunStepsPanelShown],
  );

  const handleFitToView = useCallback(
    ({
      isInitialRenderCall,
      orientation,
    }: {
      isInitialRenderCall: boolean;
      orientation?: CanvasOrientation;
    }) => {
      const effectiveOrientation = orientation ?? canvasOrientation;
      const nodes = getNodes();
      if (nodes.length === 0) return;
      const inset = revealViewportUtils.stepsPanelInset({
        isPanelShown: isRunStepsPanelShown,
        canvasWidth: flowStore.getState().width,
      });
      if (effectiveOrientation === 'horizontal') {
        const stepNodeSize = flowCanvasConsts.STEP_NODE_SIZE.horizontal;
        const minX = Math.min(...nodes.map((node) => node.position.x));
        const maxX = Math.max(...nodes.map((node) => node.position.x));
        const minY = Math.min(...nodes.map((node) => node.position.y));
        const maxY =
          Math.max(...nodes.map((node) => node.position.y)) +
          stepNodeSize.height;
        const graphWidth = Math.max(maxX - minX, stepNodeSize.width);
        const graphHeight = Math.max(maxY - minY, stepNodeSize.height);
        const zoomRatio = Math.min(
          Math.max(
            Math.min(
              (canvasWidth - inset) / graphWidth,
              canvasHeight / graphHeight,
            ),
            0.9,
          ),
          1.25,
        );
        setViewport(
          {
            x:
              -minX * zoomRatio +
              verticalPaddingOnFitView * zoomRatio +
              stepNodeSize.width +
              inset,
            y: canvasHeight / 2 - ((minY + maxY) / 2) * zoomRatio,
            zoom: zoomRatio,
          },
          {
            duration: isInitialRenderCall ? 0 : 500,
          },
        );
        return;
      }
      const graphHeight = flowCanvasUtils.calculateGraphBoundingBox({
        graph: {
          nodes: nodes as ApNode[],
          edges: [],
        },
        orientation: effectiveOrientation,
      }).height;
      const zoomRatio = Math.min(
        Math.max(canvasHeight / graphHeight, 0.9),
        1.25,
      );

      setViewport(
        {
          x: revealViewportUtils.columnLeft({
            canvasWidth,
            inset,
            stepWidth: flowCanvasConsts.AP_NODE_SIZE.STEP.width * zoomRatio,
            zoom: zoomRatio,
          }),
          y:
            nodes[0].position.y +
            verticalPaddingOnFitView * zoomRatio +
            flowCanvasConsts.AP_NODE_SIZE.STEP.height,
          zoom: zoomRatio,
        },
        {
          duration: isInitialRenderCall ? 0 : 500,
        },
      );
    },
    [
      getNodes,
      canvasHeight,
      setViewport,
      canvasWidth,
      canvasOrientation,
      isRunStepsPanelShown,
      flowStore,
    ],
  );

  useEffect(() => {
    if (!hasCanvasBeenInitialised) return;

    handleFitToView({ isInitialRenderCall: true });

    if (selectedStep) {
      revealStep({
        stepName: selectedStep,
        animate: false,
        zoomOutToFit: true,
      });
    }
  }, [hasCanvasBeenInitialised]);

  return { handleFitToView };
};

export { useFitToView };
