/**
 * @vitest-environment jsdom
 */
import {
  ApEnvironment,
  FlowActionType,
  PackageType,
  PieceType,
} from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { PieceSelectorTabType } from '@/features/pieces/stores/piece-selector-tabs-provider';
import {
  PieceStepMetadataWithSuggestions,
  StepMetadataWithSuggestions,
} from '@/features/pieces/types';
import { pieceSelectorPreviewUtils } from '@/features/pieces/utils/piece-selector-preview-utils';
import { stepUtils } from '@/features/pieces/utils/step-utils';

vi.mock('i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  t: (key: string) => key,
}));

const pieceStep = (pieceName: string): PieceStepMetadataWithSuggestions => ({
  type: FlowActionType.PIECE,
  pieceName,
  pieceVersion: '1.0.0',
  displayName: pieceName,
  logoUrl: '',
  description: '',
  categories: [],
  packageType: PackageType.REGISTRY,
  pieceType: PieceType.OFFICIAL,
  auth: undefined,
  suggestedActions: [],
  suggestedTriggers: [],
});

function names(steps: StepMetadataWithSuggestions[]): string[] {
  return steps.map((step) =>
    step.type === FlowActionType.PIECE ? step.pieceName : step.type,
  );
}

const SLACK = '@activepieces/piece-slack';
const GMAIL = '@activepieces/piece-gmail';
const NOTION = '@activepieces/piece-notion';

describe('pieceSelectorPreviewUtils.buildGroups', () => {
  const steps = [
    ...stepUtils.coreActionsMetadata(),
    pieceStep(SLACK),
    pieceStep(GMAIL),
  ];

  it('groups Explore like the builder: draft pins lead Highlights and stay out of Popular', () => {
    const groups = pieceSelectorPreviewUtils.buildGroups({
      tabType: PieceSelectorTabType.EXPLORE,
      customTabId: null,
      config: null,
      steps,
      pinnedPieces: [GMAIL, NOTION],
      searchQuery: '',
      environment: ApEnvironment.PRODUCTION,
    });
    expect(groups.map((group) => group.title)).toEqual([
      'Popular',
      'Highlights',
    ]);
    expect(names(groups[0].metadata)).toEqual([SLACK]);
    expect(names(groups[1].metadata)[0]).toBe(GMAIL);
    expect(names(groups[1].metadata)).toContain(FlowActionType.ROUTER);
  });

  it('lists the approval pieces on the Approvals tab', () => {
    const groups = pieceSelectorPreviewUtils.buildGroups({
      tabType: PieceSelectorTabType.APPROVALS,
      customTabId: null,
      config: null,
      steps,
      pinnedPieces: [],
      searchQuery: '',
      environment: ApEnvironment.PRODUCTION,
    });
    expect(groups.map((group) => group.title)).toEqual(['Approvals']);
    expect(names(groups[0].metadata)).toEqual([SLACK, GMAIL]);
  });

  it('searches every piece in one group, whatever the tab', () => {
    const groups = pieceSelectorPreviewUtils.buildGroups({
      tabType: PieceSelectorTabType.APPROVALS,
      customTabId: null,
      config: null,
      steps,
      pinnedPieces: [],
      searchQuery: ' GMAIL ',
      environment: ApEnvironment.PRODUCTION,
    });
    expect(groups.map((group) => group.title)).toEqual(['All']);
    expect(names(groups[0].metadata)).toEqual([GMAIL]);
  });

  it('renders a draft custom tab with its sections', () => {
    const groups = pieceSelectorPreviewUtils.buildGroups({
      tabType: PieceSelectorTabType.CUSTOM,
      customTabId: 'tab-1',
      config: {
        tabs: [
          {
            id: 'tab-1',
            kind: 'CUSTOM',
            title: 'Finance',
            hidden: false,
            pieceNames: [SLACK],
            sections: [
              { id: 's1', title: 'Mail', pieceNames: [GMAIL] },
              { id: 's2', title: 'Empty', pieceNames: [NOTION] },
            ],
          },
        ],
      },
      steps,
      pinnedPieces: [],
      searchQuery: '',
      environment: ApEnvironment.PRODUCTION,
    });
    expect(groups.map((group) => group.title)).toEqual(['Finance', 'Mail']);
  });
});
