import { tryCatchSync } from '@activepieces/core-utils';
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
  othersShown,
  collapsedIterations,
}: BuildRowsParams): RunStepRow[] {
  return scopeRows({
    scope: steps,
    depth: 0,
    path: [],
    context: {
      allSteps,
      loopsIndexes,
      failedOnly,
      othersShown,
      collapsedIterations,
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
  const pinned = iterations.flatMap((_, index) =>
    failed[index] || (!context.failedOnly && index === current) ? [index] : [],
  );
  const isPinned = new Set(pinned);
  const others = context.failedOnly
    ? []
    : iterations.flatMap((_, index) => (isPinned.has(index) ? [] : [index]));
  const othersShownCount = Math.min(
    context.othersShown[othersKey] ?? 0,
    others.length,
  );
  const shown = [...pinned, ...others.slice(0, othersShownCount)].sort(
    (first, second) => first - second,
  );
  const statusOf = (index: number) =>
    loopIterationUtils.getIterationStatus(iterations[index]);
  const iterationRows = shown.flatMap((index) => {
    const iterationPath = [...path, { loopName: step.name, index }];
    const iterationKey = pathKey({ path: iterationPath, name: '' });
    const expanded =
      index === current && !context.collapsedIterations.includes(iterationKey);
    const iteration = iterations[index];
    return [
      {
        kind: 'iteration' as const,
        key: iterationKey,
        depth: depth + 1,
        loopName: step.name,
        index,
        status: statusOf(index),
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
    others.length === 0
      ? []
      : [
          {
            kind: 'others',
            key: othersKey,
            depth: depth + 1,
            count: others.length,
            hidden: others.length - othersShownCount,
            status: loopIterationUtils.combineStatuses(others.map(statusOf)),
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

function readPreference(key: string): string | null {
  return tryCatchSync(() => localStorage.getItem(key)).data ?? null;
}

function savePreference({ key, value }: { key: string; value: string }) {
  tryCatchSync(() => localStorage.setItem(key, value));
}

const OPEN_KEY = 'ap.builder.runStepsPanelOpen';
const FAILED_ONLY_KEY = 'ap.builder.runStepsFailedOnly';

const preferences = {
  readOpen: () => readPreference(OPEN_KEY) !== 'closed',
  saveOpen: (open: boolean) =>
    savePreference({ key: OPEN_KEY, value: open ? 'open' : 'closed' }),
  readFailedOnly: () => readPreference(FAILED_ONLY_KEY) === 'true',
  saveFailedOnly: (failedOnly: boolean) =>
    savePreference({ key: FAILED_ONLY_KEY, value: String(failedOnly) }),
};

export const runStepsUtils = { buildRows, preferences };

export const RUN_STEPS_PANEL = { left: 8, width: 272 } as const;

type RowsContext = Omit<BuildRowsParams, 'steps'>;

type BuildRowsParams = {
  allSteps: Step[];
  steps: Record<string, StepOutput>;
  loopsIndexes: Record<string, number>;
  failedOnly: boolean;
  othersShown: Record<string, number>;
  collapsedIterations: string[];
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
      hidden: number;
      status: IterationStatus;
    };
