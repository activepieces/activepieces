// @vitest-environment jsdom
import { PieceMetadataModel } from '@activepieces/pieces-framework';
import {
  EmptyTrigger,
  FlowAction,
  FlowActionType,
  FlowOperationRequest,
  FlowOperationType,
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
  LoopOnItemsAction,
  PieceAction,
} from '@activepieces/shared';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { changeVersionUtils } from '@/app/builder/step-settings/update-piece-version-dialog/update-piece-version-utils';
import { piecesApi } from '@/features/pieces';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

const createPieceAction = ({
  name,
  pieceName,
  pieceVersion,
  nextAction,
  actionName = 'send_request',
}: {
  name: string;
  pieceName: string;
  pieceVersion: string;
  nextAction?: FlowAction;
  actionName?: string;
}): PieceAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.PIECE,
  settings: {
    pieceName,
    pieceVersion,
    actionName,
    input: {},
    propertySettings: {},
    errorHandlingOptions: {},
  },
  nextAction,
});

const createLoopAction = ({
  name,
  firstLoopAction,
  nextAction,
}: {
  name: string;
  firstLoopAction?: FlowAction;
  nextAction?: FlowAction;
}): LoopOnItemsAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.LOOP_ON_ITEMS,
  settings: { items: '{{ trigger.rows }}' },
  firstLoopAction,
  nextAction,
});

const createFlowVersion = (firstAction: FlowAction): FlowVersion => {
  const trigger: EmptyTrigger = {
    name: 'trigger',
    valid: false,
    displayName: 'Select Trigger',
    type: FlowTriggerType.EMPTY,
    settings: {},
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    nextAction: firstAction,
  };
  return {
    id: 'version-id',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    flowId: 'flow-id',
    displayName: 'Test flow',
    trigger,
    updatedBy: null,
    valid: false,
    schemaVersion: null,
    agentIds: [],
    state: FlowVersionState.DRAFT,
    connectionIds: [],
    backupFiles: null,
    notes: [],
  };
};

const HTTP = '@activepieces/piece-http';

describe('getOtherStepsToUpdate', () => {
  const nestedHttp = createPieceAction({
    name: 'http_5',
    pieceName: HTTP,
    pieceVersion: '0.9.2',
  });
  const loop = createLoopAction({ name: 'loop', firstLoopAction: nestedHttp });
  const gmail = createPieceAction({
    name: 'gmail',
    pieceName: '@activepieces/piece-gmail',
    pieceVersion: '0.9.1',
    nextAction: loop,
  });
  const alreadyOnTarget = createPieceAction({
    name: 'http_4',
    pieceName: HTTP,
    pieceVersion: '0.9.4',
    nextAction: gmail,
  });
  const olderMinor = createPieceAction({
    name: 'http_3',
    pieceName: HTTP,
    pieceVersion: '0.8.0',
    nextAction: alreadyOnTarget,
  });
  const samePatchLine = createPieceAction({
    name: 'http_2',
    pieceName: HTTP,
    pieceVersion: '~0.9.1',
    nextAction: olderMinor,
  });
  const selected = createPieceAction({
    name: 'http_1',
    pieceName: HTTP,
    pieceVersion: '0.9.1',
    nextAction: samePatchLine,
  });
  const flowVersion = createFlowVersion(selected);

  it('returns only other steps of the same piece that a patch upgrade reaches', () => {
    const steps = changeVersionUtils.getOtherStepsToUpdate({
      flowVersion,
      step: selected,
      targetVersion: '0.9.4',
    });
    expect(steps.map((step) => step.name)).toEqual(['http_2', 'http_5']);
  });

  it('returns nothing when the target is not a valid version', () => {
    const steps = changeVersionUtils.getOtherStepsToUpdate({
      flowVersion,
      step: selected,
      targetVersion: 'latest',
    });
    expect(steps).toEqual([]);
  });
});

describe('getLatestVersion', () => {
  it('returns the newer version', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: '0.9.1',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBe('0.9.4');
  });

  it('returns undefined when the current version is the newest', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: '0.9.4',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBeUndefined();
  });

  it('returns undefined instead of throwing on an invalid version', () => {
    expect(
      changeVersionUtils.getLatestVersion({
        currentVersion: 'not-a-version',
        versions: [{ version: '0.9.4' }],
      }),
    ).toBeUndefined();
  });
});

describe('applyPieceVersionChange', () => {
  const applyOperation = vi.fn<(operation: FlowOperationRequest) => void>();

  beforeEach(() => {
    applyOperation.mockClear();
    vi.spyOn(piecesApi, 'get').mockResolvedValue(httpPieceWithSendRequest);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('updates the other steps with one piece fetch and skips a step whose action is missing', async () => {
    const result = await changeVersionUtils.applyPieceVersionChange({
      step: createPieceAction({
        name: 'http_1',
        pieceName: HTTP,
        pieceVersion: '0.9.1',
      }),
      targetVersion: '0.9.4',
      currentVersion: '0.9.1',
      applyOperation,
      otherSteps: [
        createPieceAction({
          name: 'http_2',
          pieceName: HTTP,
          pieceVersion: '~0.9.2',
        }),
        createPieceAction({
          name: 'http_3',
          pieceName: HTTP,
          pieceVersion: '0.9.1',
          actionName: 'removed_action',
        }),
      ],
    });

    expect(result).toEqual({ updatedCount: 2, skippedCount: 1 });
    expect(piecesApi.get).toHaveBeenCalledTimes(1);
    expect(applyOperation.mock.calls).toEqual([
      [patchUpdateOf('http_1')],
      [patchUpdateOf('http_2')],
    ]);
  });

  it('changes no step when the selected step has no action in the target version', async () => {
    await expect(
      changeVersionUtils.applyPieceVersionChange({
        step: createPieceAction({
          name: 'http_1',
          pieceName: HTTP,
          pieceVersion: '0.9.1',
          actionName: 'removed_action',
        }),
        targetVersion: '0.9.4',
        currentVersion: '0.9.1',
        applyOperation,
        otherSteps: [
          createPieceAction({
            name: 'http_2',
            pieceName: HTTP,
            pieceVersion: '0.9.2',
          }),
        ],
      }),
    ).rejects.toThrow();
    expect(applyOperation).not.toHaveBeenCalled();
  });
});

describe('showUpdateResult', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
  });

  it('shows the result only after the saves finish', async () => {
    const save = createDeferredSave();
    changeVersionUtils.showUpdateResult({
      updatedCount: 2,
      skippedCount: 0,
      savePendingEdits: () => save.promise,
    });

    await settle();
    expect(toast.success).not.toHaveBeenCalled();

    save.finish();
    await settle();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('shows no result when a save fails', async () => {
    changeVersionUtils.showUpdateResult({
      updatedCount: 2,
      skippedCount: 1,
      savePendingEdits: () => Promise.reject(new Error('save failed')),
    });

    await settle();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

function patchUpdateOf(stepName: string) {
  return expect.objectContaining({
    type: FlowOperationType.UPDATE_ACTION,
    request: expect.objectContaining({
      name: stepName,
      settings: expect.objectContaining({ pieceVersion: '0.9.4' }),
    }),
  });
}

function createDeferredSave() {
  let resolveSave: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    resolveSave = resolve;
  });
  return { promise, finish: () => resolveSave() };
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const httpPieceWithSendRequest: PieceMetadataModel = {
  name: HTTP,
  displayName: 'HTTP',
  logoUrl: '',
  description: '',
  authors: [],
  version: '0.9.4',
  actions: {
    send_request: {
      name: 'send_request',
      displayName: 'Send HTTP request',
      description: '',
      props: {},
      requireAuth: false,
    },
  },
  triggers: {},
  contextInfo: undefined,
  projectUsage: 0,
  pieceType: PieceMetadataModel.shape.pieceType.def.entries.OFFICIAL,
  packageType: PieceMetadataModel.shape.packageType.def.entries.REGISTRY,
};
