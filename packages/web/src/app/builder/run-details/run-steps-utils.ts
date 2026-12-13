import {
  FlowActionType,
  Step,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';

import { flowRunUtils } from '@/features/flow-runs';

import { IterationStatus, loopIterationUtils } from './loop-iteration-utils';

function buildRows({
  allSteps,
  steps,
  loopsIndexes,
  failedOnly,
  openOthers,
  collapsedIteration,
}: BuildRowsParams): RunStepRow[] {
  return scopeRows({
    scope: steps,
    depth: 0,
    path: [],
    context: {
      allSteps,
      loopsIndexes,
      failedOnly,
      openOthers,
      collapsedIteration,
    },
  });
}

function scopeRows({
  scope,
  depth,
  path,
  context,
}: {
  scope: Record<string, StepOutput>;
  depth: number;
  path: LoopPosition[];
  context: RowsContext;
}): RunStepRow[] {
  return context.allSteps.flatMap((step) => {
    const output = scope[step.name];
    if (!output) {
      return [];
    }
    const key = pathKey({ path, name: step.name });
    if (output.type === FlowActionType.LOOP_ON_ITEMS && output.output) {
      return loopRows({
        step,
        key,
        status: output.status,
        duration: output.duration,
        iterations: output.output.iterations,
        depth,
        path,
        context,
      });
    }
    if (context.failedOnly && output.status !== StepOutputStatus.FAILED) {
      return [];
    }
    return [
      {
        kind: 'step' as const,
        key,
        depth,
        step,
        status: output.status,
        duration: output.duration,
        path,
      },
    ];
  });
}

function loopRows({
  step,
  key,
  status,
  duration,
  iterations,
  depth,
  path,
  context,
}: {
  step: Step;
  key: string;
  status: StepOutputStatus;
  duration: number | undefined;
  iterations: Record<string, StepOutput>[];
  depth: number;
  path: LoopPosition[];
  context: RowsContext;
}): RunStepRow[] {
  const failed = iterations.map((iteration) =>
    flowRunUtils.iterationHasFailure(iteration),
  );
  const failedCount = failed.filter(Boolean).length;
  if (
    context.failedOnly &&
    failedCount === 0 &&
    status !== StepOutputStatus.FAILED
  ) {
    return [];
  }
  const current = context.loopsIndexes[step.name] ?? 0;
  const othersKey = `${key}/others`;
  const othersOpen =
    !context.failedOnly && context.openOthers.includes(othersKey);
  const isPinned = (index: number) =>
    failed[index] || (!context.failedOnly && index === current);
  const othersCount = iterations.filter((_, index) => !isPinned(index)).length;
  const shown = iterations.flatMap((_, index) =>
    isPinned(index) || othersOpen ? [index] : [],
  );
  const iterationRows = shown.flatMap((index) => {
    const iterationPath = [...path, { loopName: step.name, index }];
    const iterationKey = pathKey({ path: iterationPath, name: '' });
    const expanded =
      index === current && iterationKey !== context.collapsedIteration;
    const iteration = iterations[index];
    return [
      {
        kind: 'iteration' as const,
        key: iterationKey,
        depth: depth + 1,
        loopName: step.name,
        index,
        status: loopIterationUtils.getIterationStatus(iteration),
        duration: Object.values(iteration).reduce(
          (sum, output) => sum + (output.duration ?? 0),
          0,
        ),
        expanded,
        path,
      },
      ...(expanded
        ? scopeRows({
            scope: iteration,
            depth: depth + 2,
            path: iterationPath,
            context,
          })
        : []),
    ];
  });
  const othersRow: RunStepRow[] =
    context.failedOnly || othersCount === 0
      ? []
      : [
          {
            kind: 'others',
            key: othersKey,
            depth: depth + 1,
            count: othersCount,
            expanded: othersOpen,
          },
        ];
  return [
    {
      kind: 'step',
      key,
      depth,
      step,
      status,
      duration,
      path,
      loop: { total: iterations.length, failed: failedCount },
    },
    ...iterationRows,
    ...othersRow,
  ];
}

function pathKey({ path, name }: { path: LoopPosition[]; name: string }) {
  return `${path.map((p) => `${p.loopName}[${p.index}]`).join('/')}/${name}`;
}

export const runStepsUtils = { buildRows };

type RowsContext = Omit<BuildRowsParams, 'steps'>;

type BuildRowsParams = {
  allSteps: Step[];
  steps: Record<string, StepOutput>;
  loopsIndexes: Record<string, number>;
  failedOnly: boolean;
  openOthers: string[];
  collapsedIteration: string | null;
};

export type LoopPosition = { loopName: string; index: number };

export type RunStepRow =
  | {
      kind: 'step';
      key: string;
      depth: number;
      step: Step;
      status: StepOutputStatus;
      duration: number | undefined;
      path: LoopPosition[];
      loop?: { total: number; failed: number };
    }
  | {
      kind: 'iteration';
      key: string;
      depth: number;
      loopName: string;
      index: number;
      status: IterationStatus;
      duration: number;
      expanded: boolean;
      path: LoopPosition[];
    }
  | {
      kind: 'others';
      key: string;
      depth: number;
      count: number;
      expanded: boolean;
    };
