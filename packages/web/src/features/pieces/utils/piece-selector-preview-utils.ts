import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  FlowActionType,
  isPieceVisible,
  PieceSelection,
  PieceSelectorConfig,
} from '@activepieces/shared';
import { t } from 'i18next';

import { PieceSelectorTabType } from '../stores/piece-selector-tabs-provider';
import {
  CategorizedStepMetadataWithSuggestions,
  PrimitiveStepMetadata,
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

const HIGHLIGHTED_CORE_STEPS = [
  FlowActionType.ROUTER,
  FlowActionType.AI_ROUTER,
  FlowActionType.CODE,
  FlowActionType.LOOP_ON_ITEMS,
  FlowActionType.PROCESS_IN_BATCHES,
];

const buildStepsMetadata = ({
  pieces,
  pieceSelection,
}: {
  pieces: PieceMetadataModelSummary[];
  pieceSelection: PieceSelection | null;
}): StepMetadataWithSuggestions[] => {
  const pieceSteps = pieces
    .filter((piece) => piece.actions > 0)
    .filter(
      (piece) =>
        !pieceSelection ||
        isPieceVisible({ pieces: pieceSelection, name: piece.name }),
    )
    .map((piece) => ({
      ...stepUtils.mapPieceToMetadata({ piece, type: 'action' }),
      suggestedActions: piece.suggestedActions,
      suggestedTriggers: piece.suggestedTriggers,
    }));
  return [...stepUtils.coreActionsMetadata(), ...pieceSteps];
};

const getCoreHighlights = (steps: StepMetadataWithSuggestions[]) =>
  HIGHLIGHTED_CORE_STEPS.map((type) =>
    steps.find((step) => step.type === type),
  ).filter((step): step is PrimitiveStepMetadata => !!step);

const getPieceStepsByName = (
  steps: StepMetadataWithSuggestions[],
  names: string[],
) => pieceSearchUtils.getPinnedPieces(steps, names);

const buildGroups = ({
  tabType,
  customTabId,
  config,
  steps,
  pinnedPieces,
  searchQuery,
}: {
  tabType: PieceSelectorTabType;
  customTabId: string | null;
  config: PieceSelectorConfig | null;
  steps: StepMetadataWithSuggestions[];
  pinnedPieces: string[];
  searchQuery: string;
}): CategorizedStepMetadataWithSuggestions[] => {
  const query = searchQuery.trim().toLowerCase();
  if (query.length > 0) {
    return nonEmpty([
      {
        title: t('All'),
        metadata: steps.filter((step) =>
          step.displayName.toLowerCase().includes(query),
        ),
      },
    ]);
  }
  const pinned = getPieceStepsByName(steps, pinnedPieces);
  const popular = pieceSearchUtils.getPopularPieces(steps, pinnedPieces);
  switch (tabType) {
    case PieceSelectorTabType.EXPLORE:
      return nonEmpty([
        { title: t('Pinned'), metadata: pinned },
        { title: t('Highlights'), metadata: getCoreHighlights(steps) },
        { title: t('Popular'), metadata: popular },
      ]);
    case PieceSelectorTabType.AI_AND_AGENTS:
      return pieceSearchUtils.getAiAndAgentsPieces(steps);
    case PieceSelectorTabType.APPS: {
      const appPieces = steps
        .filter((step) => !popular.includes(step) && !pinned.includes(step))
        .filter(pieceSearchUtils.isAppPiece);
      return nonEmpty([
        { title: t('Highlights'), metadata: pinned },
        {
          title: t('Popular'),
          metadata: popular.filter(pieceSearchUtils.isAppPiece),
        },
        { title: t('Apps'), metadata: appPieces },
      ]);
    }
    case PieceSelectorTabType.UTILITY:
      return nonEmpty([
        {
          title: t('Utility'),
          metadata: steps.filter(pieceSearchUtils.isUtilityPiece),
        },
        {
          title: t('Flow Controller'),
          metadata: steps.filter(pieceSearchUtils.isFlowController),
        },
      ]);
    case PieceSelectorTabType.APPROVALS:
      return nonEmpty([
        {
          title: t('Approvals'),
          metadata: getPieceStepsByName(steps, APPROVAL_PIECE_NAMES),
        },
      ]);
    case PieceSelectorTabType.CUSTOM: {
      const customTab = pieceSelectorCustomization.getCustomTab({
        config,
        customTabId,
      });
      if (!customTab) {
        return [];
      }
      return nonEmpty([
        {
          title: customTab.title ?? t('All'),
          metadata: getPieceStepsByName(steps, customTab.pieceNames ?? []),
        },
        ...(customTab.sections ?? []).map((section) => ({
          title: section.title,
          metadata: getPieceStepsByName(steps, section.pieceNames),
        })),
      ]);
    }
    case PieceSelectorTabType.NONE:
      return [];
  }
};

const nonEmpty = (groups: CategorizedStepMetadataWithSuggestions[]) =>
  groups.filter((group) => group.metadata.length > 0);

export const pieceSelectorPreviewUtils = {
  buildStepsMetadata,
  buildGroups,
};
