// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { ActionBase } from '@activepieces/pieces-framework';
import {
  FlowActionType,
  FlowOperationType,
  PackageType,
  PieceType,
  StepLocationRelativeToParent,
} from '@activepieces/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PieceActionsOrTriggersList } from '@/app/builder/pieces-selector/piece-actions-or-triggers-list';
import { PieceSearchProvider, PieceSelectorOperation } from '@/features/pieces';

vi.mock('i18next', () => ({
  t: (key: string, options?: { count?: number }) =>
    options?.count === undefined ? key : `${key}:${options.count}`,
}));

vi.mock('@/app/builder/builder-hooks', () => ({
  useBuilderStateContext: <T,>(
    selector: (state: { handleAddingOrUpdatingStep: () => void }) => T,
  ) => selector({ handleAddingOrUpdatingStep: vi.fn() }),
}));

vi.mock('@/components/providers/telemetry-provider', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}));

describe('PieceActionsOrTriggersList', () => {
  it('counts the actions in the list in the piece header', () => {
    render(
      <PieceSearchProvider>
        <PieceActionsOrTriggersList
          nested={false}
          operation={OPERATION}
          stepMetadataWithSuggestions={{
            type: FlowActionType.PIECE,
            pieceName: '@activepieces/piece-slack',
            pieceVersion: '0.1.0',
            displayName: 'Slack',
            logoUrl: 'https://cdn.activepieces.com/pieces/slack.png',
            description: 'Slack',
            categories: [],
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            auth: undefined,
            suggestedActions: [action('Send Message'), action('Get User')],
            suggestedTriggers: [],
          }}
        />
      </PieceSearchProvider>,
    );

    expect(screen.getByText('pieceActionCount:2')).toBeTruthy();
    expect(screen.getByTestId('action-or-trigger-Send Message')).toBeTruthy();
    expect(screen.getByTestId('action-or-trigger-Get User')).toBeTruthy();
  });
});

function action(displayName: string): ActionBase {
  return {
    name: displayName,
    displayName,
    description: `${displayName}.`,
    props: {},
    requireAuth: true,
  };
}

const OPERATION: PieceSelectorOperation = {
  type: FlowOperationType.ADD_ACTION,
  actionLocation: {
    parentStep: 'trigger',
    stepLocationRelativeToParent: StepLocationRelativeToParent.AFTER,
  },
};
