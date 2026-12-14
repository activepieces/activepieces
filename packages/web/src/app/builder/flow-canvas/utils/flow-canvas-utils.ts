import { isNil } from '@activepieces/core-utils';
import {
  FlowAction,
  FlowActionType,
  FlowOperationType,
  flowCanvasUtils as sharedFlowCanvasUtils,
  flowStructureUtil,
  FlowVersion,
  LoopOnItemsAction,
  BranchedAction,
  ProcessInBatchesAction,
  StepLocationRelativeToParent,
  FlowTrigger,
  FlowTriggerType,
  Note,
  Step,
} from '@activepieces/shared';
import { t } from 'i18next';

import { NEW_FLOW_QUERY_PARAM } from '@/lib/route-utils';

import { batchRegionUtils } from './batch-region';
import { canvasElementIds } from './canvas-element-ids';
import { flowCanvasLayoutConsts } from './layout-consts';
import {
  ApBigAddButtonNode,
  ApButtonData,
  ApEdge,
  ApEdgeType,
  ApGraph,
  ApGraphEndNode,
  ApLoopReturnNode,
  ApNode,
  ApNodeType,
  ApStepNode,
  ApStraightLineEdge,
  CanvasOrientation,
} from './types';

/**
 * How the horizontal canvas works: the graph is always built in "layout
 * space", the coordinate system of the vertical canvas, where y advances along
 * the flow and x spreads branches side by side. The only orientation-specific
 * inputs are the node sizes and gaps from ORIENTATION_LAYOUT (horizontal steps
 * are compact squares). For the horizontal canvas the finished graph is then
 * reflected across the y = x axis — node positions by transposeGraphPositions
 * below, edge SVG paths by svgPathUtils.transposePath inside the edge
 * components — turning the top-to-bottom layout into a left-to-right one.
 */
const getLayout = (orientation: CanvasOrientation) =>
  flowCanvasLayoutConsts.ORIENTATION_LAYOUT[orientation];

const createBigAddButtonGraph: (params: {
  parentStep: FlowAction;
  nodeData: ApBigAddButtonNode['data'];
  orientation: CanvasOrientation;
}) => ApGraph = ({ parentStep, nodeData, orientation }) => {
  const layout = getLayout(orientation);
  const bigAddButtonNode: ApBigAddButtonNode = {
    id: canvasElementIds.bigAddButtonId({
      parentStepName: parentStep.name,
      edgeId: nodeData.edgeId,
    }),
    type: ApNodeType.BIG_ADD_BUTTON,
    position: { x: 0, y: 0 },
    data: nodeData,
    selectable: false,
    style: {
      pointerEvents: 'all',
    },
  };
  const graphEndNode: ApGraphEndNode = {
    id: `${parentStep.name}-subgraph-end-${nodeData.edgeId}`,
    type: ApNodeType.GRAPH_END_WIDGET as const,
    position: {
      x: layout.stepCrossSize / 2,
      y: layout.stepAlongSize + layout.spaceAlongBetweenSteps,
    },
    data: {},
    selectable: false,
  };

  const straightLineEdge: ApStraightLineEdge = {
    id: `big-button-straight-line-for${nodeData.edgeId}`,
    source: bigAddButtonNode.id,
    target: `${parentStep.name}-subgraph-end-${nodeData.edgeId}`,
    type: ApEdgeType.STRAIGHT_LINE as const,
    data: {
      drawArrowHead: false,
      hideAddButton: true,
      parentStepName: parentStep.name,
    },
  };
  return {
    nodes: [bigAddButtonNode, graphEndNode],
    edges: [straightLineEdge],
  };
};

const createStepGraph: (params: {
  step: FlowAction | FlowTrigger;
  graphAlongSize: number;
  orientation: CanvasOrientation;
}) => ApGraph = ({ step, graphAlongSize, orientation }) => {
  const layout = getLayout(orientation);
  const stepNode: ApStepNode = {
    id: step.name,
    type: ApNodeType.STEP as const,
    position: { x: 0, y: 0 },
    data: {
      step,
    },
    selectable: step.name !== 'trigger',
    draggable: true,
    style: {
      pointerEvents: 'all',
    },
  };

  const graphEndNode: ApGraphEndNode = {
    id: `${step.name}-subgraph-end`,
    type: ApNodeType.GRAPH_END_WIDGET as const,
    position: {
      x: layout.stepCrossSize / 2,
      y: graphAlongSize,
    },
    data: {},
    selectable: false,
  };

  const straightLineEdge: ApStraightLineEdge = {
    id: `${step.name}-${step.nextAction?.name ?? 'graph-end'}-edge`,
    source: step.name,
    target: `${step.name}-subgraph-end`,
    type: ApEdgeType.STRAIGHT_LINE as const,
    data: {
      drawArrowHead: !isNil(step.nextAction),
      parentStepName: step.name,
    },
  };
  return {
    nodes: [stepNode, graphEndNode],
    edges:
      !sharedFlowCanvasUtils.isLoopOrBatchStep(step) &&
      !flowStructureUtil.isBranchedAction(step) &&
      !flowStructureUtil.hasContinueOnFailureBranches(step)
        ? [straightLineEdge]
        : [],
  };
};

const buildFlowGraph: (params: {
  step: FlowAction | FlowTrigger | undefined;
  orientation: CanvasOrientation;
}) => ApGraph = ({ step, orientation }) => {
  if (isNil(step)) {
    return {
      nodes: [],
      edges: [],
    };
  }
  const layout = getLayout(orientation);
  const graph: ApGraph = createStepGraph({
    step,
    graphAlongSize: layout.stepAlongSize + layout.spaceAlongBetweenSteps,
    orientation,
  });
  const childGraph =
    step.type === FlowActionType.PROCESS_IN_BATCHES
      ? buildBatchChildGraph({ step, orientation })
      : sharedFlowCanvasUtils.isLoopOrBatchStep(step)
      ? buildLoopChildGraph({ step, orientation })
      : flowStructureUtil.isBranchedAction(step)
      ? buildRouterChildGraph({ step, orientation })
      : flowStructureUtil.hasContinueOnFailureBranches(step)
      ? buildContinueOnFailureBranchesGraph({ step, orientation })
      : null;

  const graphWithChild = childGraph ? mergeGraph(graph, childGraph) : graph;
  const nextStepGraph = buildFlowGraph({
    step: step.nextAction,
    orientation,
  });
  return mergeGraph(
    graphWithChild,
    offsetGraph(nextStepGraph, {
      x: 0,
      y: calculateGraphBoundingBox({ graph: graphWithChild, orientation })
        .height,
    }),
  );
};

function offsetGraph(
  graph: ApGraph,
  offset: { x: number; y: number },
): ApGraph {
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      position: {
        x: node.position.x + offset.x,
        y: node.position.y + offset.y,
      },
      zIndex: 50,
    })),
    edges: graph.edges.map((edge) => ({
      ...edge,
      zIndex: 50,
    })),
  };
}

function transposeGraphPositions(graph: ApGraph): ApGraph {
  return {
    nodes: graph.nodes.map(transposeNode),
    edges: graph.edges,
  };
}

function transposeNode(node: ApNode): ApNode {
  const position = { x: node.position.y, y: node.position.x };
  if (node.type !== ApNodeType.BATCH_REGION) {
    return { ...node, position };
  }
  const { width, height } = node.data.size;
  return {
    ...node,
    position,
    data: { ...node.data, size: { width: height, height: width } },
  };
}

function mergeGraph(graph1: ApGraph, graph2: ApGraph): ApGraph {
  return {
    nodes: [...graph1.nodes, ...graph2.nodes],
    edges: [...graph1.edges, ...graph2.edges],
  };
}

function createFocusStepInGraphParams(stepName: string) {
  return {
    nodes: [{ id: stepName }],
    duration: 1000,
    maxZoom: 1.25,
    minZoom: 1.25,
  };
}

const calculateGraphBoundingBox = ({
  graph,
  orientation,
}: {
  graph: ApGraph;
  orientation: CanvasOrientation;
}) => {
  const layout = getLayout(orientation);
  const minX = Math.min(
    ...graph.nodes
      .filter((node) =>
        flowCanvasLayoutConsts.doesNodeAffectBoundingBox(node.type),
      )
      .map((node) => node.position.x),
  );
  const minY = Math.min(...graph.nodes.map((node) => node.position.y));
  const maxX = Math.max(
    ...graph.nodes
      .filter((node) =>
        flowCanvasLayoutConsts.doesNodeAffectBoundingBox(node.type),
      )
      .map((node) => node.position.x + layout.stepCrossSize),
  );
  const maxY = Math.max(...graph.nodes.map((node) => node.position.y));
  const width = maxX - minX;
  const height = maxY - minY;

  return {
    width,
    height,
    left: -minX + layout.stepCrossSize / 2,
    right: maxX - layout.stepCrossSize / 2,
    top: minY,
    bottom: maxY,
  };
};

const buildBatchChildGraph: (params: {
  step: ProcessInBatchesAction;
  orientation: CanvasOrientation;
}) => ApGraph = ({ step, orientation }) => {
  const layout = getLayout(orientation);
  const isBatchEmpty = isNil(step.firstLoopAction);
  const childGraph = step.firstLoopAction
    ? buildFlowGraph({ step: step.firstLoopAction, orientation })
    : createBigAddButtonGraph({
        parentStep: step,
        nodeData: {
          parentStepName: step.name,
          stepLocationRelativeToParent:
            StepLocationRelativeToParent.INSIDE_BATCH,
          edgeId: canvasElementIds.batchStartEdgeId(step.name),
        },
        orientation,
      });

  const childGraphOffsetY =
    layout.stepAlongSize + layout.spaceAlongBetweenSteps;
  const childGraphAfterOffset = offsetGraph(childGraph, {
    x: 0,
    y: childGraphOffsetY,
  });

  const subgraphEndSubNode: ApGraphEndNode = {
    id: canvasElementIds.batchSubgraphEndId(step.name),
    type: ApNodeType.GRAPH_END_WIDGET,
    position: {
      x: layout.stepCrossSize / 2,
      y:
        childGraphOffsetY +
        calculateGraphBoundingBox({ graph: childGraph, orientation }).height +
        layout.spaceAlongBetweenSteps,
    },
    data: {},
    selectable: false,
  };

  const edges: ApEdge[] = [
    {
      id: canvasElementIds.batchStartEdgeId(step.name),
      source: step.name,
      target: `${step.name}-subgraph-end`,
      type: ApEdgeType.STRAIGHT_LINE as const,
      data: {
        drawArrowHead: !isBatchEmpty,
        hideAddButton: isBatchEmpty,
        parentStepName: step.name,
        stepLocationRelativeToParent: StepLocationRelativeToParent.INSIDE_BATCH,
      },
    },
    {
      id: `${step.name}-batch-end-edge`,
      source: childGraphAfterOffset.nodes.at(-1)!.id,
      target: subgraphEndSubNode.id,
      type: ApEdgeType.STRAIGHT_LINE as const,
      data: {
        drawArrowHead: !isNil(step.nextAction),
        parentStepName: step.name,
      },
    },
  ];

  return {
    nodes: [...childGraphAfterOffset.nodes, subgraphEndSubNode],
    edges: [...edges, ...childGraphAfterOffset.edges],
  };
};

const buildLoopChildGraph: (params: {
  step: LoopOnItemsAction;
  orientation: CanvasOrientation;
}) => ApGraph = ({ step, orientation }) => {
  const layout = getLayout(orientation);
  const stepLocationRelativeToParent = StepLocationRelativeToParent.INSIDE_LOOP;
  const childGraph = step.firstLoopAction
    ? buildFlowGraph({
        step: step.firstLoopAction,
        orientation,
      })
    : createBigAddButtonGraph({
        parentStep: step,
        nodeData: {
          parentStepName: step.name,
          stepLocationRelativeToParent,
          edgeId: `${step.name}-loop-start-edge`,
        },
        orientation,
      });

  const childGraphBoundingBox = calculateGraphBoundingBox({
    graph: childGraph,
    orientation,
  });
  const deltaLeftX =
    -(
      childGraphBoundingBox.width +
      layout.stepCrossSize +
      layout.crossGapBetweenBranches -
      layout.stepCrossSize / 2 -
      childGraphBoundingBox.right
    ) /
      2 -
    layout.stepCrossSize / 2;

  const loopReturnNode: ApLoopReturnNode = {
    id: `${step.name}-loop-return-node`,
    type: ApNodeType.LOOP_RETURN_NODE,
    position: {
      x: deltaLeftX + layout.stepCrossSize / 2,
      y:
        layout.stepAlongSize +
        layout.loopOffsetAlong +
        childGraphBoundingBox.height / 2,
    },
    data: {},
    selectable: false,
  };
  const childGraphAfterOffset = offsetGraph(childGraph, {
    x:
      deltaLeftX +
      layout.stepCrossSize +
      layout.crossGapBetweenBranches +
      childGraphBoundingBox.left,
    y: layout.loopOffsetAlong + layout.stepAlongSize,
  });
  const edges: ApEdge[] = [
    {
      id: `${step.name}-loop-start-edge`,
      source: step.name,
      target: `${childGraph.nodes[0].id}`,
      type: ApEdgeType.LOOP_START_EDGE as const,
      data: {
        isLoopEmpty: isNil(step.firstLoopAction),
        stepLocationRelativeToParent,
      },
    },
    {
      id: `${step.name}-loop-return-node`,
      source: `${childGraph.nodes[childGraph.nodes.length - 1].id}`,
      target: `${step.name}-loop-return-node`,
      type: ApEdgeType.LOOP_RETURN_EDGE as const,
      data: {
        parentStepName: step.name,
        isLoopEmpty: isNil(step.firstLoopAction),
        drawArrowHeadAfterEnd: !isNil(step.nextAction),
        verticalSpaceBetweenReturnNodeStartAndEnd:
          childGraphBoundingBox.height + layout.spaceAlongBetweenSteps,
      },
    },
  ];

  const subgraphEndSubNode: ApGraphEndNode = {
    id: `${step.name}-loop-subgraph-end`,
    type: ApNodeType.GRAPH_END_WIDGET,
    position: {
      x: layout.stepCrossSize / 2,
      y:
        layout.stepAlongSize +
        layout.loopOffsetAlong +
        childGraphBoundingBox.height +
        flowCanvasLayoutConsts.ARC_LENGTH +
        layout.spaceAlongBetweenSteps,
    },
    data: {},
    selectable: false,
  };

  return {
    nodes: [loopReturnNode, ...childGraphAfterOffset.nodes, subgraphEndSubNode],
    edges: [...edges, ...childGraphAfterOffset.edges],
  };
};

const buildRouterChildGraph = ({
  step,
  orientation,
}: {
  step: BranchedAction;
  orientation: CanvasOrientation;
}) => {
  const layout = getLayout(orientation);
  const childGraphs = step.children.map((branch, index) => {
    return branch
      ? buildFlowGraph({ step: branch, orientation })
      : createBigAddButtonGraph({
          parentStep: step,
          nodeData: {
            parentStepName: step.name,
            stepLocationRelativeToParent:
              StepLocationRelativeToParent.INSIDE_BRANCH,
            branchIndex: index,
            edgeId: `${step.name}-branch-${index}-start-edge`,
          },
          orientation,
        });
  });

  const childGraphsAfterOffset = offsetRouterChildSteps({
    childGraphs,
    orientation,
  });

  const maxHeight = Math.max(
    ...childGraphsAfterOffset.map(
      (cg) => calculateGraphBoundingBox({ graph: cg, orientation }).height,
    ),
  );

  const subgraphEndSubNode: ApGraphEndNode = {
    id: `${step.name}-branch-subgraph-end`,
    type: ApNodeType.GRAPH_END_WIDGET,
    position: {
      x: layout.stepCrossSize / 2,
      y:
        layout.stepAlongSize +
        layout.routerOffsetAlong +
        maxHeight +
        flowCanvasLayoutConsts.ARC_LENGTH +
        layout.spaceAlongBetweenSteps,
    },
    data: {},
    selectable: false,
  };
  const edges: ApEdge[] = childGraphsAfterOffset
    .map((childGraph, branchIndex) => {
      return [
        {
          id: `${step.name}-branch-${branchIndex}-start-edge`,
          source: step.name,
          target: `${childGraph.nodes[0].id}`,
          type: ApEdgeType.ROUTER_START_EDGE as const,
          data: {
            isBranchEmpty: isNil(step.children[branchIndex]),
            label:
              step.settings.branches[branchIndex]?.branchName ??
              `${t('Branch')} ${branchIndex + 1} (missing branch)`,
            branchIndex,
            stepLocationRelativeToParent:
              StepLocationRelativeToParent.INSIDE_BRANCH as const,
            drawHorizontalLine:
              branchIndex === 0 ||
              branchIndex === childGraphsAfterOffset.length - 1,
            drawStartingVerticalLine: branchIndex === 0,
          },
        },
        {
          id: `${step.name}-branch-${branchIndex}-end-edge`,
          source: `${childGraph.nodes.at(-1)!.id}`,
          target: subgraphEndSubNode.id,
          type: ApEdgeType.ROUTER_END_EDGE as const,
          data: {
            drawEndingVerticalLine: branchIndex === 0,
            verticalSpaceBetweenLastNodeInBranchAndEndLine:
              subgraphEndSubNode.position.y -
              childGraph.nodes.at(-1)!.position.y -
              layout.spaceAlongBetweenSteps -
              flowCanvasLayoutConsts.ARC_LENGTH,
            drawHorizontalLine:
              branchIndex === 0 ||
              branchIndex === childGraphsAfterOffset.length - 1,
            routerOrBranchStepName: step.name,
            isNextStepEmpty: isNil(step.nextAction),
          },
        },
      ];
    })
    .flat();

  return {
    nodes: [
      ...childGraphsAfterOffset.map((cg) => cg.nodes).flat(),
      subgraphEndSubNode,
    ],
    edges: [...childGraphsAfterOffset.map((cg) => cg.edges).flat(), ...edges],
  };
};

const buildContinueOnFailureBranchesGraph = ({
  step,
  orientation,
}: {
  step: FlowAction;
  orientation: CanvasOrientation;
}): ApGraph => {
  const layout = getLayout(orientation);
  const branches =
    step.type === FlowActionType.CODE || step.type === FlowActionType.PIECE
      ? step.continueOnFailureBranches
      : undefined;
  const branchOrder = [
    {
      branch: branches?.onSuccess,
      label: t('Success'),
      location: StepLocationRelativeToParent.INSIDE_ON_SUCCESS_BRANCH as const,
    },
    {
      branch: branches?.onFailure,
      label: t('Failure'),
      location: StepLocationRelativeToParent.INSIDE_ON_FAILURE_BRANCH as const,
    },
  ];

  const childGraphs = branchOrder.map(({ branch, location }, index) =>
    branch
      ? buildFlowGraph({ step: branch, orientation })
      : createBigAddButtonGraph({
          parentStep: step,
          nodeData: {
            parentStepName: step.name,
            stepLocationRelativeToParent: location,
            edgeId: `${step.name}-cof-branch-${index}-start-edge`,
          },
          orientation,
        }),
  );

  const childGraphsAfterOffset = offsetRouterChildSteps({
    childGraphs,
    orientation,
  });

  const maxHeight = Math.max(
    ...childGraphsAfterOffset.map(
      (cg) => calculateGraphBoundingBox({ graph: cg, orientation }).height,
    ),
  );

  const subgraphEndSubNode: ApGraphEndNode = {
    id: `${step.name}-cof-subgraph-end`,
    type: ApNodeType.GRAPH_END_WIDGET,
    position: {
      x: layout.stepCrossSize / 2,
      y:
        layout.stepAlongSize +
        layout.routerOffsetAlong +
        maxHeight +
        flowCanvasLayoutConsts.ARC_LENGTH +
        layout.spaceAlongBetweenSteps,
    },
    data: {},
    selectable: false,
  };

  const edges: ApEdge[] = childGraphsAfterOffset
    .map((childGraph, branchIndex) => {
      const { label, location, branch } = branchOrder[branchIndex];
      return [
        {
          id: `${step.name}-cof-branch-${branchIndex}-start-edge`,
          source: step.name,
          target: `${childGraph.nodes[0].id}`,
          type: ApEdgeType.ROUTER_START_EDGE as const,
          data: {
            isBranchEmpty: isNil(branch),
            label,
            stepLocationRelativeToParent: location,
            drawHorizontalLine: true,
            drawStartingVerticalLine: branchIndex === 0,
          },
        },
        {
          id: `${step.name}-cof-branch-${branchIndex}-end-edge`,
          source: `${childGraph.nodes.at(-1)!.id}`,
          target: subgraphEndSubNode.id,
          type: ApEdgeType.ROUTER_END_EDGE as const,
          data: {
            drawEndingVerticalLine: branchIndex === 0,
            verticalSpaceBetweenLastNodeInBranchAndEndLine:
              subgraphEndSubNode.position.y -
              childGraph.nodes.at(-1)!.position.y -
              layout.spaceAlongBetweenSteps -
              flowCanvasLayoutConsts.ARC_LENGTH,
            drawHorizontalLine: true,
            routerOrBranchStepName: step.name,
            isNextStepEmpty: isNil(step.nextAction),
          },
        },
      ];
    })
    .flat();

  return {
    nodes: [
      ...childGraphsAfterOffset.map((cg) => cg.nodes).flat(),
      subgraphEndSubNode,
    ],
    edges: [...childGraphsAfterOffset.map((cg) => cg.edges).flat(), ...edges],
  };
};

const offsetRouterChildSteps = ({
  childGraphs,
  orientation,
}: {
  childGraphs: ApGraph[];
  orientation: CanvasOrientation;
}) => {
  const layout = getLayout(orientation);
  const boundingBoxes = childGraphs.map((g) =>
    calculateGraphBoundingBox({ graph: g, orientation }),
  );
  const offsets = sharedFlowCanvasUtils.computeRouterChildOffsets(
    boundingBoxes,
    layout.routerBranchGap,
  );
  return childGraphs.map((g, i) =>
    offsetGraph(g, {
      x: offsets[i],
      y: layout.stepAlongSize + layout.routerOffsetAlong,
    }),
  );
};

const slotAttributesFromAddButtonData = (data: ApButtonData) => ({
  'data-parent-step': data.parentStepName,
  'data-step-location': data.stepLocationRelativeToParent,
  'data-branch-index': 'branchIndex' in data ? data.branchIndex : undefined,
});

const createAddOperationFromAddButtonData = (data: ApButtonData) => {
  if (
    data.stepLocationRelativeToParent ===
    StepLocationRelativeToParent.INSIDE_BRANCH
  ) {
    return {
      type: FlowOperationType.ADD_ACTION,
      actionLocation: {
        parentStep: data.parentStepName,
        stepLocationRelativeToParent: data.stepLocationRelativeToParent,
        branchIndex: data.branchIndex,
      },
    } as const;
  }
  return {
    type: FlowOperationType.ADD_ACTION,
    actionLocation: {
      parentStep: data.parentStepName,
      stepLocationRelativeToParent: data.stepLocationRelativeToParent,
    },
  } as const;
};

function buildNotesGraph(notes: Note[]): ApGraph {
  return {
    nodes: notes.map((note) => ({
      id: note.id,
      type: ApNodeType.NOTE,
      draggable: true,
      position: note.position,
      data: {
        content: note.content,
        creatorId: note.ownerId,
        color: note.color,
        size: note.size,
      },
    })),
    edges: [],
  };
}

function determineInitiallySelectedStep(
  failedStepNameInRun: string | null,
  flowVersion: FlowVersion,
): string | null {
  const firstInvalidStep = flowStructureUtil
    .getAllSteps(flowVersion.trigger)
    .find((s) => !s.valid);
  const isNewFlow = window.location.search.includes(NEW_FLOW_QUERY_PARAM);
  if (failedStepNameInRun) {
    return failedStepNameInRun;
  }
  if (isNewFlow) {
    return null;
  }
  return firstInvalidStep?.name ?? 'trigger';
}
const getStepDisplayName = (step: Step): string => {
  return step.type === FlowTriggerType.EMPTY
    ? t('Select Trigger')
    : step.displayName;
};

const getBranchDisplayName = (branchName: string): string => {
  switch (branchName) {
    case 'Otherwise':
      return t('Otherwise');
    case 'Branch 1':
      return t('Branch 1');
    case 'Route 1':
      return t('Route 1');
    default:
      return branchName;
  }
};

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

const doesSelectionRectangleExist = () => {
  return (
    document.querySelector(
      `.${flowCanvasLayoutConsts.NODE_SELECTION_RECT_CLASS_NAME}`,
    ) !== null
  );
};
export const flowCanvasUtils = {
  createFlowGraph({
    version,
    notes,
    orientation,
  }: {
    version: FlowVersion;
    notes: Note[];
    orientation: CanvasOrientation;
  }): ApGraph {
    const stepsGraph = buildFlowGraph({
      step: version.trigger,
      orientation,
    });
    const notesGraph = buildNotesGraph(notes);
    const graphEndWidget = stepsGraph.nodes.findLast(
      (node) => node.type === ApNodeType.GRAPH_END_WIDGET,
    ) as ApGraphEndNode;
    if (graphEndWidget) {
      graphEndWidget.data.showWidget = true;
    } else {
      console.warn('Flow end widget not found');
    }
    const batchRegionsGraph: ApGraph = {
      nodes: batchRegionUtils.buildBatchRegionNodes({
        graph: stepsGraph,
        version,
        orientation,
      }),
      edges: [],
    };
    const layoutGraph = mergeGraph(stepsGraph, batchRegionsGraph);
    const orientedGraph =
      orientation === 'horizontal'
        ? transposeGraphPositions(layoutGraph)
        : layoutGraph;
    return mergeGraph(orientedGraph, notesGraph);
  },
  createFocusStepInGraphParams,
  calculateGraphBoundingBox,
  slotAttributesFromAddButtonData,
  createAddOperationFromAddButtonData,
  determineInitiallySelectedStep,
  doesSelectionRectangleExist,
  getBranchDisplayName,
  stepsPanelInset,
  getStepDisplayName,
};
