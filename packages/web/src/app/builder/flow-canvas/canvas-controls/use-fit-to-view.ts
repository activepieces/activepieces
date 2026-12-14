import { useReactFlow } from '@xyflow/react';
import { useCallback, useEffect } from 'react';

import { useBuilderStateContext } from '../../builder-hooks';
import { flowCanvasConsts } from '../utils/consts';
import { flowCanvasUtils } from '../utils/flow-canvas-utils';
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
  const { setViewport, getNodes, getNode, getViewport } = useReactFlow();
  const canvasOrientation = useBuilderStateContext(
    (state) => state.canvasOrientation,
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
            Math.min(canvasWidth / graphWidth, canvasHeight / graphHeight),
            0.9,
          ),
          1.25,
        );
        setViewport(
          {
            x:
              -minX * zoomRatio +
              verticalPaddingOnFitView * zoomRatio +
              stepNodeSize.width,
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
          x:
            canvasWidth / 2 -
            (flowCanvasConsts.AP_NODE_SIZE.STEP.width * zoomRatio) / 2,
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
    [getNodes, canvasHeight, setViewport, canvasWidth, canvasOrientation],
  );

  const adjustViewportForSelectedStep = (stepId: string) => {
    const node = getNode(stepId);
    if (!node) return;
    const viewport = getViewport();
    const stepSize = flowCanvasConsts.STEP_NODE_SIZE[canvasOrientation];
    const delta = {
      x: distanceIntoView({
        start: node.position.x * viewport.zoom + viewport.x,
        size: (node.measured?.width ?? stepSize.width) * viewport.zoom,
        viewSize: canvasWidth,
        margin: SIDE_MARGIN,
      }),
      y: distanceIntoView({
        start: node.position.y * viewport.zoom + viewport.y,
        size: (node.measured?.height ?? stepSize.height) * viewport.zoom,
        viewSize: canvasHeight,
        margin: verticalPaddingOnFitView,
      }),
    };
    const stepRight =
      (node.position.x + (node.measured?.width ?? stepSize.width)) *
        viewport.zoom +
      viewport.x +
      delta.x;
    delta.x += distanceToRevealLoopControls({
      shift: delta,
      room: canvasWidth - SIDE_MARGIN - stepRight,
      canvasHeight,
    });
    if (delta.x !== 0 || delta.y !== 0) {
      setViewport({
        x: viewport.x + delta.x,
        y: viewport.y + delta.y,
        zoom: viewport.zoom,
      });
    }
  };

  useEffect(() => {
    if (!hasCanvasBeenInitialised) return;

    handleFitToView({ isInitialRenderCall: true });

    if (selectedStep) {
      adjustViewportForSelectedStep(selectedStep);
    }
  }, [hasCanvasBeenInitialised]);

  return { handleFitToView };
};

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

function distanceToRevealLoopControls({
  shift,
  room,
  canvasHeight,
}: {
  shift: { x: number; y: number };
  room: number;
  canvasHeight: number;
}): number {
  const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
  if (!pane || room <= 0) {
    return 0;
  }
  const lefts = Array.from(
    document.querySelectorAll('[data-loop-control]'),
    (control) => control.getBoundingClientRect(),
  )
    .filter((rect) => {
      const top = rect.top - pane.top + shift.y;
      return top < canvasHeight && top + rect.height > 0;
    })
    .map((rect) => rect.left - pane.left + shift.x);
  if (lefts.length === 0) {
    return 0;
  }
  return Math.min(Math.max(SIDE_MARGIN - Math.min(...lefts), 0), room);
}

const SIDE_MARGIN = 32;

export { useFitToView };
