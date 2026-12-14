// @vitest-environment jsdom
import {
  FlowActionType,
  FlowRun,
  FlowRunStatus,
  GenericStepOutput,
  LoopStepOutput,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import {
  IterationStatus,
  loopIterationUtils,
} from '@/app/builder/run-details/loop-iteration-utils';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';

const email = (status: StepOutputStatus): Record<string, StepOutput> => ({
  email: GenericStepOutput.create({
    type: FlowActionType.PIECE,
    status,
    input: {},
  }),
});

const loop = (iterations: Record<string, StepOutput>[]): LoopStepOutput =>
  LoopStepOutput.init({ input: {} }).setIterations(iterations);

const invoices = (failedIndexes: number[]): LoopStepOutput =>
  loop(
    Array.from({ length: 4 }, (_, index) =>
      email(
        failedIndexes.includes(index)
          ? StepOutputStatus.FAILED
          : StepOutputStatus.SUCCEEDED,
      ),
    ),
  );

const nestedRun: Record<string, StepOutput> = {
  customers: loop([
    { invoices: invoices([]) },
    { invoices: invoices([2]) },
    { invoices: invoices([]) },
    { invoices: invoices([0, 3]) },
  ]),
};

describe('flowRunUtils loop failures', () => {
  it('opens every loop on the path to the first failed step', () => {
    expect(flowRunUtils.findFirstFailure(nestedRun)).toEqual({
      stepName: 'email',
      loopsIndexes: { customers: 1, invoices: 2 },
    });
  });

  it('skips failed steps outside loops when looking for a failed iteration', () => {
    const steps = {
      ...email(StepOutputStatus.FAILED),
      ...nestedRun,
    };

    expect(flowRunUtils.findFirstFailure(steps)?.loopsIndexes).toEqual({});
    expect(flowRunUtils.findFirstIterationFailure(steps)).toEqual({
      stepName: 'email',
      loopsIndexes: { customers: 1, invoices: 2 },
    });
  });

  it('opens each loop on its own first failed iteration', () => {
    const run = {
      status: FlowRunStatus.SUCCEEDED,
      steps: { first: invoices([2]), second: invoices([1, 3]) },
    } as unknown as FlowRun;

    expect(flowRunUtils.pinLoopsToIterationsWithFailedStep(run, {})).toEqual({
      first: 2,
      second: 1,
    });
  });

  it('counts the outer loop iterations that hold a failure, as its loop control does', () => {
    expect(flowRunUtils.countFailedIterations(nestedRun)).toBe(2);
  });
});

describe('loopIterationUtils.groupIntoDots', () => {
  it('groups long loops and points each dot at its first failure', () => {
    const statuses: IterationStatus[] = Array.from(
      { length: 1200 },
      (_, index) =>
        index < 1000 ? StepOutputStatus.SUCCEEDED : loopIterationUtils.NOT_RUN,
    );
    statuses[7] = StepOutputStatus.FAILED;
    statuses[999] = loopIterationUtils.NOT_RUN;

    const dots = loopIterationUtils.groupIntoDots({
      statuses,
      maxDots: 600,
    });

    expect(dots).toHaveLength(600);
    expect(dots[3]).toEqual({
      firstIndex: 6,
      lastIndex: 7,
      targetIndex: 7,
      status: StepOutputStatus.FAILED,
    });
    expect(dots[499].status).toBe(loopIterationUtils.PARTLY_RUN);
    expect(dots[500].status).toBe(loopIterationUtils.NOT_RUN);
  });
});
