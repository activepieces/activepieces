import {
  FlowActionType,
  GenericStepOutput,
  LoopStepOutput,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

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

  it('counts failed iterations of the innermost loop only', () => {
    expect(flowRunUtils.countFailedIterations(nestedRun)).toBe(3);
  });
});
