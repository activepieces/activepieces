// @vitest-environment jsdom
import {
  FlowAction,
  FlowActionType,
  FlowTrigger,
  FlowTriggerType,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { flowStepUtils } from '@/features/all-items/lib/flow-steps';

describe('flowStepUtils.coreLogoUrl', () => {
  it('gives an empty trigger the empty trigger icon', () => {
    expect(flowStepUtils.coreLogoUrl(emptyTrigger())).toBe(
      'https://cdn.activepieces.com/pieces/new-core/empty-trigger.svg',
    );
  });

  it('gives a code step the code icon', () => {
    expect(flowStepUtils.coreLogoUrl(codeStep())).toBe(
      'https://cdn.activepieces.com/pieces/new-core/code.svg',
    );
  });

  it('leaves a piece step to the piece list', () => {
    expect(flowStepUtils.coreLogoUrl(pieceStep())).toBeUndefined();
  });
});

function emptyTrigger(): FlowTrigger {
  return {
    name: 'trigger',
    valid: false,
    displayName: 'Select Trigger',
    type: FlowTriggerType.EMPTY,
    settings: {},
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
  };
}

function codeStep(): FlowAction {
  return {
    name: 'step_1',
    valid: true,
    displayName: 'Code',
    skip: false,
    type: FlowActionType.CODE,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    settings: {
      sourceCode: { code: '', packageJson: '{}' },
      input: {},
      errorHandlingOptions: undefined,
    },
  };
}

function pieceStep(): FlowAction {
  return {
    name: 'step_2',
    valid: true,
    displayName: 'Send message',
    skip: false,
    type: FlowActionType.PIECE,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    settings: {
      pieceName: '@activepieces/piece-slack',
      pieceVersion: '0.1.0',
      actionName: 'send_message',
      input: {},
      propertySettings: {},
      errorHandlingOptions: undefined,
    },
  };
}
