import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { ApEnvironment, PieceSelectorConfig } from '@activepieces/shared';
import { t } from 'i18next';

import { PieceSelectorTabType } from '../stores/piece-selector-tabs-provider';
import {
  CategorizedStepMetadataWithSuggestions,
  StepMetadataWithSuggestions,
} from '../types';

import { pieceSearchUtils } from './piece-search-utils';
import { pieceSelectorCustomization } from './piece-selector-customization';
import { stepUtils } from './step-utils';

const APPROVAL_PIECE_NAMES = [
  '@activepieces/piece-slack',
  '@activepieces/piece-discord',
  '@activepieces/piece-microsoft-teams',
  '@activepieces/piece-microsoft-outlook',
  '@activepieces/piece-gmail',
  '@activepieces/piece-telegram-bot',
];

const pieceToStep = (
  piece: PieceMetadataModelSummary,
): StepMetadataWithSuggestions => ({
  ...stepUtils.mapPieceToMetadata({ piece, type: 'action' }),
  suggestedActions: piece.suggestedActions,
  suggestedTriggers: piece.suggestedTriggers,
});

const buildStepsMetadata = (
  pieces: PieceMetadataModelSummary[],
): StepMetadataWithSuggestions[] => [
  ...stepUtils.coreActionsMetadata(),
  ...pieces.filter((piece) => piece.actions > 0).map(pieceToStep),
];

const buildGroups = ({
  tabType,
  customTabId,
  config,
  steps,
  pinnedPieces,
  searchQuery,
  environment,
}: {
  tabType: PieceSelectorTabType;
  customTabId: string | null;
  config: PieceSelectorConfig | null;
  steps: StepMetadataWithSuggestions[];
  pinnedPieces: string[];
  searchQuery: string;
  environment: ApEnvironment | null | undefined;
}): CategorizedStepMetadataWithSuggestions[] => {
  const query = searchQuery.trim().toLowerCase();
  const searching = query.length > 0;
  if (!searching && tabType === PieceSelectorTabType.APPROVALS) {
    return nonEmpty([
      {
        title: t('Approvals'),
        metadata: pieceSearchUtils.getPinnedPieces(steps, APPROVAL_PIECE_NAMES),
      },
    ]);
  }
  return nonEmpty(
    pieceSearchUtils.getTabCategories({
      pieces: searching
        ? steps.filter((step) => step.displayName.toLowerCase().includes(query))
        : steps,
      tab: searching ? PieceSelectorTabType.NONE : tabType,
      customTab: pieceSelectorCustomization.getCustomTab({
        config,
        customTabId,
      }),
      pinnedPieceNames: pinnedPieces,
      type: 'action',
      environment,
    }),
  );
};

const nonEmpty = (groups: CategorizedStepMetadataWithSuggestions[]) =>
  groups.filter((group) => group.metadata.length > 0);

export const pieceSelectorPreviewUtils = {
  buildStepsMetadata,
  buildGroups,
  pieceToStep,
};
