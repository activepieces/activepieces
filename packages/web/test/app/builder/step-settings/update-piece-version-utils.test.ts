// @vitest-environment jsdom
import {
  EmptyTrigger,
  FlowAction,
  FlowActionType,
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
  LoopOnItemsAction,
  PieceAction,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { changeVersionUtils } from '@/app/builder/step-settings/update-piece-version-dialog/update-piece-version-utils';

const createPieceAction = ({
  name,
  pieceName,
  pieceVersion,
  nextAction,
}: {
  name: string;
  pieceName: string;
  pieceVersion: string;
  nextAction?: FlowAction;
}): PieceAction => ({
  name,
  valid: true,
  displayName: name,
  lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  type: FlowActionType.PIECE,
  settings: {
    pieceName,
    pieceVersion,
    actionName: 'send_request',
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
