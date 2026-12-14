// @vitest-environment jsdom
import {
  CodeAction,
  FlowActionType,
  GenericStepOutput,
  LoopOnItemsAction,
  LoopStepOutput,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { runStepsUtils } from '@/app/builder/run-details/run-steps-utils';

describe('runStepsUtils.buildRows', () => {
  it('lists failed iterations under the loop and folds the rest into one row', () => {
    expect(build({}).map(describeRow)).toEqual([
      'step fetch',
      'step loop',
      'iteration 2 FAILED',
      'step email',
      'iteration 4 FAILED',
      'others 3 hidden 3 SUCCEEDED',
      'step summary',
    ]);
  });

  it('keeps only the path to each failure when failed only is on', () => {
    expect(build({ failedOnly: true }).map(describeRow)).toEqual([
      'step loop',
      'iteration 2 FAILED',
      'step email',
      'iteration 4 FAILED',
    ]);
  });

  it('shows the folded iterations in order once opened', () => {
    const rows = build({ othersShown: { '/loop/others': 100 } });

    expect(rows.map(describeRow)).toEqual([
      'step fetch',
      'step loop',
      'iteration 1 SUCCEEDED',
      'iteration 2 FAILED',
      'step email',
      'iteration 3 SUCCEEDED',
      'iteration 4 FAILED',
      'iteration 5 SUCCEEDED',
      'others 3 hidden 0 SUCCEEDED',
      'step summary',
    ]);
  });

  it('hides the steps of a collapsed iteration', () => {
    const rows = build({ collapsedRows: ['loop[1]/'] });

    expect(rows.map(describeRow)).not.toContain('step email');
  });

  it('hides the iterations of a collapsed loop', () => {
    const rows = build({ collapsedRows: ['/loop'] });

    expect(rows.map(describeRow)).toEqual([
      'step fetch',
      'step loop',
      'step summary',
    ]);
  });

  it('gives the folded row the status of what it holds', () => {
    const rows = build({ runningLast: true });

    expect(rows.map(describeRow)).toContain('others 3 hidden 3 RUNNING');
  });

  it('keeps a failed loop with no failed iteration when failed only is on', () => {
    const rows = runStepsUtils.buildRows({
      ...params({}),
      steps: {
        loop: LoopStepOutput.init({ input: {} })
          .setIterations([{ email: output(StepOutputStatus.SUCCEEDED) }])
          .setStatus(StepOutputStatus.FAILED),
      },
      failedOnly: true,
    });

    expect(rows.map(describeRow)).toEqual(['step loop']);
  });

  it('opens a loop inside a loop on the current iterations', () => {
    const rows = runStepsUtils.buildRows({
      ...params({}),
      allSteps: [outerLoop, loopStep, email],
      steps: {
        outer: LoopStepOutput.init({ input: {} }).setIterations([
          { loop: invoices({ runningLast: false }) },
        ]),
      },
    });

    expect(rows.map(describeRow).slice(0, 5)).toEqual([
      'step outer',
      'iteration 1 FAILED',
      'step loop',
      'iteration 2 FAILED',
      'step email',
    ]);
  });

  it('returns no rows for a run without step output', () => {
    expect(runStepsUtils.buildRows({ ...params({}), steps: {} })).toEqual([]);
  });
});

const code = (name: string): CodeAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.CODE,
  settings: {
    sourceCode: { code: '', packageJson: '{}' },
    input: {},
    errorHandlingOptions: {},
  },
});

const loop = (name: string, body: CodeAction | LoopOnItemsAction) =>
  ({
    name,
    valid: true,
    displayName: name,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    type: FlowActionType.LOOP_ON_ITEMS,
    settings: { items: '{{ trigger.rows }}' },
    firstLoopAction: body,
  } satisfies LoopOnItemsAction);

const email = code('email');
const loopStep = loop('loop', email);
const outerLoop = loop('outer', loopStep);

function output(status: StepOutputStatus): StepOutput {
  return GenericStepOutput.create({
    type: FlowActionType.CODE,
    status,
    input: {},
  });
}

function invoices({ runningLast }: { runningLast: boolean }) {
  return LoopStepOutput.init({ input: {} }).setIterations(
    [0, 1, 2, 3, 4].map((index) => ({
      email: output(
        index === 1 || index === 3
          ? StepOutputStatus.FAILED
          : runningLast && index === 4
          ? StepOutputStatus.RUNNING
          : StepOutputStatus.SUCCEEDED,
      ),
    })),
  );
}

function params({
  failedOnly = false,
  othersShown = {},
  collapsedRows = [],
  runningLast = false,
}: {
  failedOnly?: boolean;
  othersShown?: Record<string, number>;
  collapsedRows?: string[];
  runningLast?: boolean;
}) {
  return {
    allSteps: [code('fetch'), loopStep, email, code('summary')],
    steps: {
      fetch: output(StepOutputStatus.SUCCEEDED),
      loop: invoices({ runningLast }),
      summary: output(StepOutputStatus.SUCCEEDED),
    },
    loopsIndexes: { loop: 1 },
    failedOnly,
    othersShown,
    collapsedRows,
  };
}

function build(options: Parameters<typeof params>[0]) {
  return runStepsUtils.buildRows(params(options));
}

function describeRow(row: ReturnType<typeof build>[number]): string {
  switch (row.kind) {
    case 'step':
      return `step ${row.step.name}`;
    case 'iteration':
      return `iteration ${row.index + 1} ${row.status}`;
    case 'others':
      return `others ${row.count} hidden ${row.hidden} ${row.status}`;
  }
}
