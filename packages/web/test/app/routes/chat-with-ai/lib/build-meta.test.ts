import { BuildPlanEvent } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({
  default: { language: 'en-US' },
  t: (key: string, options?: Record<string, unknown>) =>
    options ? `${key}|${JSON.stringify(options)}` : key,
}));

const { buildMeta } = await import('@/app/routes/chat-with-ai/lib/build-meta');
const { rowsAreFlows } = await import(
  '@/app/routes/chat-with-ai/lib/rows-are-flows'
);

function planOf(
  phase: BuildPlanEvent['phase'],
  ids: string[],
  statuses: BuildPlanEvent['steps'][number]['status'][],
): BuildPlanEvent {
  return {
    buildId: 'b',
    flowId: 'flow1',
    phase,
    updatedAt: '',
    steps: ids.map((id, i) => ({ id, label: id, status: statuses[i] })),
  };
}

const STEP_IDS = ['flow1:0', 'flow1:1', 'flow1:2'];
const FLOW_IDS = ['flow1', 'flow2', 'flow3'];

describe('rowsAreFlows', () => {
  it('is false for the steps of one flow and true for flow rows', () => {
    expect(
      rowsAreFlows({
        build: planOf('done', STEP_IDS, ['done', 'done', 'done']),
      }),
    ).toBe(false);
    expect(
      rowsAreFlows({
        build: planOf('done', FLOW_IDS, ['done', 'done', 'done']),
      }),
    ).toBe(true);
  });

  it('is true while planned flow rows are not built yet', () => {
    const build = planOf('building', ['a', 'b'], ['pending', 'pending']);
    build.steps[0].flowName = 'First flow';
    expect(rowsAreFlows({ build: { ...build, flowId: undefined } })).toBe(true);
  });

  it('is false before a flow exists', () => {
    const build = planOf('building', ['a', 'b'], ['done', 'pending']);
    expect(rowsAreFlows({ build: { ...build, flowId: undefined } })).toBe(
      false,
    );
  });
});

describe('buildMeta', () => {
  it('counts steps for one flow and flows for a solution', () => {
    const single = planOf('done', STEP_IDS, ['done', 'done', 'done']);
    const multi = planOf('done', FLOW_IDS, ['done', 'done', 'done']);
    expect(buildMeta({ build: single, interrupted: false })).toContain('steps');
    expect(buildMeta({ build: multi, interrupted: false })).toContain('flows');
    expect(buildMeta({ build: multi, interrupted: false })).not.toContain(
      'step',
    );
  });

  it('counts only real flows in a finished solution, never a planned row that has no flow', () => {
    const multi: BuildPlanEvent = {
      ...planOf('done', [], []),
      steps: [
        { id: 'flow1', flowId: 'flow1', label: 'Digest', status: 'done' },
        {
          id: 'deals',
          flowName: 'Deals to Slack',
          label: 'Deals to Slack',
          status: 'failed',
        },
        { id: 'flow3', flowId: 'flow3', label: 'Helper', status: 'done' },
      ],
    };
    expect(buildMeta({ build: multi, interrupted: false })).toBe(
      '{count, plural, =1 {1 new flow} other {# new flows}}|{"count":2}',
    );
  });

  it('counts saved solutions whose rows keep the flow id only in the row id', () => {
    const legacy = planOf(
      'done',
      ['aaaaaaaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaaaaaaa2'],
      ['done', 'failed'],
    );
    expect(buildMeta({ build: legacy, interrupted: false })).toBe(
      '{count, plural, =1 {1 new flow} other {# new flows}}|{"count":2} · {count} failed|{"count":1}',
    );
  });

  it('says flow N of M while building a solution', () => {
    const multi = planOf('building', FLOW_IDS, [
      'done',
      'in_progress',
      'pending',
    ]);
    expect(buildMeta({ build: multi, interrupted: false })).toBe(
      'New flows · flow {current} of {total}|{"current":2,"total":3}',
    );
  });

  it('says where it stopped for failed and interrupted builds', () => {
    const failed = planOf('failed', STEP_IDS, ['done', 'failed', 'pending']);
    expect(buildMeta({ build: failed, interrupted: false })).toContain(
      '"current":2',
    );
    const interrupted = planOf('testing', FLOW_IDS, [
      'done',
      'in_progress',
      'pending',
    ]);
    expect(buildMeta({ build: interrupted, interrupted: true })).toBe(
      'Stopped at flow {current} of {total}|{"current":2,"total":3}',
    );
  });

  it('counts only flow rows, not table rows, while a solution builds or stops', () => {
    const build: BuildPlanEvent = {
      ...planOf('building', [], []),
      steps: [
        { id: 'tables', label: 'Leads table', status: 'done' },
        {
          id: 'digest',
          flowName: 'Digest',
          label: 'Digest',
          status: 'in_progress',
        },
        { id: 'deals', flowName: 'Deals', label: 'Deals', status: 'pending' },
      ],
    };
    expect(buildMeta({ build, interrupted: false })).toBe(
      'New flows · flow {current} of {total}|{"current":1,"total":2}',
    );
    expect(buildMeta({ build, interrupted: true })).toBe(
      'Stopped at flow {current} of {total}|{"current":1,"total":2}',
    );
  });
});
