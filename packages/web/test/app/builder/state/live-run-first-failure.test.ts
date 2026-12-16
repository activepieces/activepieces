// @vitest-environment jsdom
import {
  CodeAction,
  FlowActionType,
  FlowOperationStatus,
  FlowRun,
  FlowRunStatus,
  FlowStatus,
  FlowTriggerType,
  FlowVersionState,
  GenericStepOutput,
  LoopStepOutput,
  PopulatedFlow,
  RunEnvironment,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { createElement } from 'react';
import { io } from 'socket.io-client';
import { describe, expect, it, vi } from 'vitest';

import {
  BuilderStateContext,
  BuilderStore,
  createBuilderStore,
} from '@/app/builder/builder-hooks';
import { flowCanvasHooks } from '@/app/builder/flow-canvas/hooks';
import { RightSideBarType } from '@/app/builder/types';
import { flowRunUtils } from '@/features/flow-runs';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('live test run', () => {
  it('opens on the first failed iteration when the run finishes', () => {
    const store = createStore();
    store.getState().setRun(run(FlowRunStatus.RUNNING, 2), flow.version);

    store.getState().setRun(run(FlowRunStatus.SUCCEEDED, 3), flow.version);

    expect(store.getState().loopsIndexes.loop).toBe(0);
    expect(store.getState().selectedStep).toBe('email');
  });

  it('keeps the delayed auto-focus on the first failure once the run ends', () => {
    const store = createStore();
    store.getState().setRun(run(FlowRunStatus.RUNNING, 2), flow.version);
    store.getState().setRun(run(FlowRunStatus.SUCCEEDED, 3), flow.version);
    const { status, steps } = store.getState().run!;

    expect(
      flowRunUtils.findStepToFocus({
        status: FlowRunStatus.RUNNING,
        steps: steps ?? {},
      }),
    ).toBe('notify');
    expect(flowRunUtils.findStepToFocus({ status, steps: steps ?? {} })).toBe(
      'email',
    );
  });

  it('keeps the 500 ms auto-focus on the first failure after the run ends', () => {
    vi.useFakeTimers();
    const store = createStore();
    store.getState().setRun(run(FlowRunStatus.RUNNING, 2), flow.version);
    renderHook(() => flowCanvasHooks.useFocusOnStep(), {
      wrapper: ({ children }) =>
        createElement(
          ReactFlowProvider,
          null,
          createElement(
            BuilderStateContext.Provider,
            { value: store },
            children,
          ),
        ),
    });

    act(() => {
      store.getState().setRun(run(FlowRunStatus.SUCCEEDED, 3), flow.version);
    });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(store.getState().selectedStep).toBe('email');
    vi.useRealTimers();
  });

  it('leaves the Runs panel open when the run finishes', () => {
    const store = createStore();
    store.getState().setRun(run(FlowRunStatus.RUNNING, 2), flow.version);
    store.setState({ rightSidebar: RightSideBarType.RUNS });

    store.getState().setRun(run(FlowRunStatus.SUCCEEDED, 3), flow.version);

    expect(store.getState().selectedStep).not.toBe('email');
    expect(store.getState().loopsIndexes.loop).toBe(0);
    expect(store.getState().rightSidebar).toBe(RightSideBarType.RUNS);
  });

  it('keeps the iteration the user picked during the run', () => {
    const store = createStore();
    store.getState().setRun(run(FlowRunStatus.RUNNING, 2), flow.version);
    store.getState().selectStepByName('loop');

    store.getState().setRun(run(FlowRunStatus.SUCCEEDED, 3), flow.version);

    expect(store.getState().loopsIndexes.loop).toBe(1);
    expect(store.getState().selectedStep).toBe('loop');
  });
});

const email: CodeAction = {
  name: 'email',
  valid: true,
  displayName: 'email',
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.CODE,
  settings: {
    sourceCode: { code: '', packageJson: '{}' },
    input: {},
    errorHandlingOptions: {},
  },
};

const flow: PopulatedFlow = {
  id: 'flow-1',
  created: '2026-01-01T00:00:00.000Z',
  updated: '2026-01-01T00:00:00.000Z',
  projectId: 'project-1',
  externalId: 'flow-1',
  ownerId: null,
  folderId: null,
  status: FlowStatus.DISABLED,
  publishedVersionId: null,
  metadata: null,
  operationStatus: FlowOperationStatus.NONE,
  timeSavedPerRun: null,
  templateId: null,
  createdBy: null,
  version: {
    id: 'version-1',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    flowId: 'flow-1',
    displayName: 'Test flow',
    updatedBy: null,
    valid: true,
    schemaVersion: null,
    agentIds: [],
    state: FlowVersionState.DRAFT,
    connectionIds: [],
    backupFiles: null,
    notes: [],
    trigger: {
      name: 'trigger',
      valid: true,
      displayName: 'Trigger',
      type: FlowTriggerType.EMPTY,
      settings: {},
      lastUpdatedDate: '2026-01-01T00:00:00.000Z',
      nextAction: {
        name: 'loop',
        valid: true,
        displayName: 'loop',
        lastUpdatedDate: '2026-01-01T00:00:00.000Z',
        type: FlowActionType.LOOP_ON_ITEMS,
        settings: { items: '{{ trigger.rows }}' },
        firstLoopAction: email,
        nextAction: { ...email, name: 'notify', displayName: 'notify' },
      },
    },
  },
};

function run(status: FlowRunStatus, iterationCount: number): FlowRun {
  const iterations: Record<string, StepOutput>[] = Array.from(
    { length: iterationCount },
    (_, index) => ({
      email: GenericStepOutput.create({
        type: FlowActionType.CODE,
        status: iterationStatus({ index, iterationCount, status }),
        input: {},
      }),
    }),
  );
  return {
    id: 'run-1',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    projectId: 'project-1',
    flowId: 'flow-1',
    flowVersionId: 'version-1',
    status,
    environment: RunEnvironment.TESTING,
    failParentOnFailure: false,
    tags: [],
    logsFileId: null,
    steps: {
      loop: LoopStepOutput.init({ input: {} })
        .setIterations(iterations)
        .setStatus(
          status === FlowRunStatus.RUNNING
            ? StepOutputStatus.RUNNING
            : StepOutputStatus.SUCCEEDED,
        ),
      ...(status === FlowRunStatus.SUCCEEDED && {
        notify: GenericStepOutput.create({
          type: FlowActionType.CODE,
          status: StepOutputStatus.SUCCEEDED,
          input: {},
        }),
      }),
    },
  } satisfies FlowRun;
}

function createStore(): BuilderStore {
  return createBuilderStore({
    flow,
    flowVersion: flow.version,
    readonly: true,
    hideTestWidget: false,
    run: null,
    outputSampleData: {},
    inputSampleData: {},
    socket: io('http://localhost', { autoConnect: false }),
    queryClient: new QueryClient(),
  });
}

function iterationStatus({
  index,
  iterationCount,
  status,
}: {
  index: number;
  iterationCount: number;
  status: FlowRunStatus;
}): StepOutputStatus {
  if (index === 0) {
    return StepOutputStatus.FAILED;
  }
  return status === FlowRunStatus.RUNNING && index === iterationCount - 1
    ? StepOutputStatus.RUNNING
    : StepOutputStatus.SUCCEEDED;
}
