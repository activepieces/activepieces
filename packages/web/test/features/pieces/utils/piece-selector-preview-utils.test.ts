/**
 * @vitest-environment jsdom
 */
import { FlowActionType, PackageType, PieceType } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { PieceSelectorTabType } from '@/features/pieces/stores/piece-selector-tabs-provider';
import { PieceStepMetadataWithSuggestions } from '@/features/pieces/types';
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

const SLACK = '@activepieces/piece-slack';
const GMAIL = '@activepieces/piece-gmail';
const NOTION = '@activepieces/piece-notion';

describe('pieceSelectorPreviewUtils.buildGroups', () => {
  const steps = [
    ...stepUtils.coreActionsMetadata(),
    pieceStep(SLACK),
    pieceStep(GMAIL),
  ];

  it('shows draft pins first in Explore and keeps them out of Popular', () => {
    const groups = pieceSelectorPreviewUtils.buildGroups({
      tabType: PieceSelectorTabType.EXPLORE,
      customTabId: null,
      config: null,
      steps,
      pinnedPieces: [GMAIL, NOTION],
      searchQuery: '',
    });
    const titles = groups.map((group) => group.title);
    expect(titles).toEqual(['Pinned', 'Popular', 'Highlights']);
    const names = (index: number) =>
      groups[index].metadata.map((step) =>
        step.type === FlowActionType.PIECE ? step.pieceName : step.type,
      );
    expect(names(0)).toEqual([GMAIL]);
    expect(names(1)).toEqual([SLACK]);
    expect(names(2)[0]).toBe(FlowActionType.ROUTER);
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
    });
    expect(groups.map((group) => group.title)).toEqual(['Finance', 'Mail']);
  });
});
