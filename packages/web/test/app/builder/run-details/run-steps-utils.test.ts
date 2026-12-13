// @vitest-environment jsdom
import {
  FlowActionType,
  GenericStepOutput,
  LoopStepOutput,
  Step,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { runStepsUtils } from '@/app/builder/run-details/run-steps-utils';

describe('runStepsUtils.buildRows', () => {
  it('lists failed iterations under the loop and folds the rest into one row', () => {
    const rows = build({ failedOnly: false });

    expect(rows.map(describeRow)).toEqual([
      'step fetch',
      'step loop',
      'iteration 2 FAILED',
      'step email',
      'iteration 4 FAILED',
      'others 3',
      'step summary',
    ]);
  });

  it('keeps only the path to each failure when failed only is on', () => {
    const rows = build({ failedOnly: true });

    expect(rows.map(describeRow)).toEqual([
      'step loop',
      'iteration 2 FAILED',
      'step email',
      'iteration 4 FAILED',
    ]);
  });
});

function build({ failedOnly }: { failedOnly: boolean }) {
  return runStepsUtils.buildRows({
    allSteps: ['fetch', 'loop', 'email', 'summary'].map(
      (name) => ({ name, displayName: name } as Step),
    ),
    steps: {
      fetch: output(StepOutputStatus.SUCCEEDED),
      loop: LoopStepOutput.init({ input: {} }).setIterations(
        [0, 1, 2, 3, 4].map((index) => ({
          email: output(
            index === 1 || index === 3
              ? StepOutputStatus.FAILED
              : StepOutputStatus.SUCCEEDED,
          ),
        })),
      ),
      summary: output(StepOutputStatus.SUCCEEDED),
    },
    loopsIndexes: { loop: 1 },
    failedOnly,
    openOthers: [],
    collapsedIteration: null,
  });
}

function output(status: StepOutputStatus): StepOutput {
  return GenericStepOutput.create({
    type: FlowActionType.PIECE,
    status,
    input: {},
  });
}

function describeRow(row: ReturnType<typeof build>[number]): string {
  switch (row.kind) {
    case 'step':
      return `step ${row.step.name}`;
    case 'iteration':
      return `iteration ${row.index + 1} ${row.status}`;
    case 'others':
      return `others ${row.count}`;
  }
}
