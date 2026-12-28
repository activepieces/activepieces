import {
  PieceCategory,
  FlowTriggerType,
  FlowActionType,
  AI_PIECE_NAME,
  ApEnvironment,
  PieceSelectorTabConfig,
} from '@activepieces/shared';
import { t } from 'i18next';

import { PieceSelectorTabType } from '@/features/pieces/stores/piece-selector-tabs-provider';
import {
  CategorizedStepMetadataWithSuggestions,
  PieceStepMetadataWithSuggestions,
  StepMetadata,
  StepMetadataWithSuggestions,
} from '@/features/pieces/types';

const isFlowController = (stepMetadata: StepMetadata) => {
  if (
    stepMetadata.type === FlowActionType.PIECE ||
    stepMetadata.type === FlowTriggerType.PIECE
  ) {
    return stepMetadata.categories.includes(PieceCategory.FLOW_CONTROL);
  }
  return (
    stepMetadata.type === FlowActionType.LOOP_ON_ITEMS ||
    stepMetadata.type === FlowActionType.PROCESS_IN_BATCHES ||
    stepMetadata.type === FlowActionType.ROUTER ||
    stepMetadata.type === FlowActionType.AI_ROUTER
  );
};

const getAiAndAgentsPieces = (queryResult: StepMetadataWithSuggestions[]) => {
  const res: CategorizedStepMetadataWithSuggestions[] = [];
  const pieces = filterResultByPieceType(queryResult);
  const aiAndAgentsPieces = pieces.filter(isAiAndAgentPiece);
  const recommendedCategory: CategorizedStepMetadataWithSuggestions = {
    title: t('Recommended'),
    metadata: [],
  };
  const othersCategory: CategorizedStepMetadataWithSuggestions = {
    title: t('Others'),
    metadata: [],
  };
  const recommendedPieces = aiAndAgentsPieces.filter((piece) =>
    piece.categories.includes(PieceCategory.UNIVERSAL_AI),
  );
  if (recommendedPieces.length > 0) {
    recommendedCategory.metadata = recommendedPieces;
    res.push(recommendedCategory);
  }
  const otherPieces = aiAndAgentsPieces.filter(
    (piece) => !recommendedPieces.includes(piece),
  );
  if (otherPieces.length > 0) {
    othersCategory.metadata = otherPieces;
    res.push(othersCategory);
  }
  return res;
};

const isAiAndAgentPiece = (stepMetadata: StepMetadata) => {
  if (
    stepMetadata.type === FlowActionType.PIECE ||
    stepMetadata.type === FlowTriggerType.PIECE
  ) {
    return stepMetadata.categories.some((category) =>
      [
        PieceCategory.UNIVERSAL_AI,
        PieceCategory.ARTIFICIAL_INTELLIGENCE,
      ].includes(category as PieceCategory),
    );
  }
  return false;
};

const isUtilityPiece = (metadata: StepMetadata) =>
  metadata.type !== FlowTriggerType.PIECE &&
  metadata.type !== FlowActionType.PIECE
    ? !isFlowController(metadata)
    : metadata.categories.includes(PieceCategory.CORE) &&
      !isFlowController(metadata);

const isAppPiece = (metadata: StepMetadata) => {
  return (
    !isUtilityPiece(metadata) &&
    !isAiAndAgentPiece(metadata) &&
    !isFlowController(metadata)
  );
};

const getPinnedPieces = (
  queryResult: StepMetadataWithSuggestions[],
  pinnedPiecesNames: string[],
) => {
  const pieces = filterResultByPieceType(queryResult);
  const pinnedPieces = pieces.filter((piece) =>
    pinnedPiecesNames.includes(piece.pieceName),
  );
  return sortByPieceNameOrder(pinnedPieces, pinnedPiecesNames);
};

const POPULAR_PIECES_NAMES = [
  '@activepieces/piece-google-sheets',
  '@activepieces/piece-slack',
  '@activepieces/piece-notion',
  '@activepieces/piece-gmail',
  '@activepieces/piece-hubspot',
  '@activepieces/piece-openai',
  '@activepieces/piece-google-forms',
  '@activepieces/piece-google-drive',
  '@activepieces/piece-google-docs',
];
const getPopularPieces = (
  queryResult: StepMetadataWithSuggestions[],
  pinnedPiecesNames: string[],
) => {
  const pieces = filterResultByPieceType(queryResult);
  const popularPieces = pieces.filter(
    (piece) =>
      POPULAR_PIECES_NAMES.includes(piece.pieceName) &&
      !pinnedPiecesNames.includes(piece.pieceName),
  );
  return sortByPieceNameOrder(popularPieces, POPULAR_PIECES_NAMES);
};

const filterResultByPieceType = (
  queryResult: StepMetadataWithSuggestions[],
) => {
  return queryResult.filter(
    (piece): piece is PieceStepMetadataWithSuggestions =>
      piece.type === FlowActionType.PIECE ||
      piece.type === FlowTriggerType.PIECE,
  );
};

const getHighlightedPieces = (
  queryResult: StepMetadataWithSuggestions[],
  type: 'action' | 'trigger',
) => {
  const pieces = filterResultByPieceType(queryResult);
  const highlightedPiecesNames =
    type === 'action'
      ? HIGHLIGHTED_PIECES_NAMES_FOR_ACTIONS
      : HIGHLIGHTED_PIECES_NAMES_FOR_TRIGGERS;
  const highlightedPieces = pieces.filter((piece) =>
    highlightedPiecesNames.includes(piece.pieceName),
  );
  return sortByPieceNameOrder(
    highlightedPieces,
    type === 'action'
      ? HIGHLIGHTED_PIECES_NAMES_FOR_ACTIONS
      : HIGHLIGHTED_PIECES_NAMES_FOR_TRIGGERS,
  );
};
const sortByPieceNameOrder = (
  searchResult: StepMetadataWithSuggestions[],
  orderNames: string[],
): StepMetadataWithSuggestions[] => {
  const pieces = filterResultByPieceType(searchResult);
  return pieces.sort((a, b) => {
    return orderNames.indexOf(a.pieceName) - orderNames.indexOf(b.pieceName);
  });
};
const HIGHLIGHTED_PIECES_NAMES_FOR_TRIGGERS = [
  '@activepieces/piece-webhook',
  '@activepieces/piece-schedule',
  '@activepieces/piece-manual-trigger',
  '@activepieces/piece-forms',
  '@activepieces/piece-tables',
];

const APPROVAL_PIECES = [
  {
    pieceName: '@activepieces/piece-slack',
    actionNames: [
      'request_approval_message',
      'request_approval_direct_message',
    ],
  },
  {
    pieceName: '@activepieces/piece-discord',
    actionNames: ['request_approval_message'],
  },
  {
    pieceName: '@activepieces/piece-microsoft-teams',
    actionNames: [
      'request_approval_direct_message',
      'request_approval_in_channel',
    ],
  },
  {
    pieceName: '@activepieces/piece-microsoft-outlook',
    actionNames: ['request_approval_in_mail'],
  },
  {
    pieceName: '@activepieces/piece-gmail',
    actionNames: ['request_approval_in_mail'],
  },
  {
    pieceName: '@activepieces/piece-telegram-bot',
    actionNames: ['request_approval_message'],
  },
];

const HIGHLIGHTED_PIECES_NAMES_FOR_ACTIONS = [
  AI_PIECE_NAME,
  '@activepieces/piece-http',
  '@activepieces/piece-tables',
  '@activepieces/piece-forms',
  '@activepieces/piece-webhook',
  '@activepieces/piece-text-helper',
  '@activepieces/piece-date-helper',
];

const getTabCategories = ({
  pieces,
  tab,
  customTab,
  pinnedPieceNames,
  type,
  environment,
}: {
  pieces: StepMetadataWithSuggestions[];
  tab: PieceSelectorTabType;
  customTab: PieceSelectorTabConfig | null;
  pinnedPieceNames: string[];
  type: 'action' | 'trigger';
  environment: ApEnvironment | null | undefined;
}): CategorizedStepMetadataWithSuggestions[] => {
  switch (tab) {
    case PieceSelectorTabType.EXPLORE:
      return getExploreCategories({
        pieces,
        pinnedPieceNames,
        type,
        environment,
      });
    case PieceSelectorTabType.UTILITY:
      return [
        { title: t('Utility'), metadata: pieces.filter(isUtilityPiece) },
        {
          title: t('Flow Controller'),
          metadata: pieces.filter(isFlowController),
        },
      ];
    case PieceSelectorTabType.AI_AND_AGENTS:
      return getAiAndAgentsPieces(pieces);
    case PieceSelectorTabType.APPROVALS:
      return getApprovalCategories(pieces);
    case PieceSelectorTabType.CUSTOM:
      return getCustomTabCategories({ pieces, customTab });
    case PieceSelectorTabType.APPS:
      return getAppsCategories({ pieces, pinnedPieceNames });
    case PieceSelectorTabType.NONE:
      return pieces.length > 0 ? [{ title: t('All'), metadata: pieces }] : [];
  }
};

function getExploreCategories({
  pieces,
  pinnedPieceNames,
  type,
  environment,
}: {
  pieces: StepMetadataWithSuggestions[];
  pinnedPieceNames: string[];
  type: 'action' | 'trigger';
  environment: ApEnvironment | null | undefined;
}): CategorizedStepMetadataWithSuggestions[] {
  if (environment === ApEnvironment.DEVELOPMENT) {
    return [{ title: t('Popular'), metadata: pieces }];
  }
  const highlights = getHighlightedPieces(pieces, type);
  const firstOfType = (stepType: FlowActionType) =>
    pieces.find((piece) => piece.type === stepType);
  const routerPiece = firstOfType(FlowActionType.ROUTER);
  const aiRouterPiece = firstOfType(FlowActionType.AI_ROUTER);
  const codePiece = firstOfType(FlowActionType.CODE);
  const loopPiece = firstOfType(FlowActionType.LOOP_ON_ITEMS);
  const processInBatchesPiece = firstOfType(FlowActionType.PROCESS_IN_BATCHES);
  if (routerPiece) {
    highlights.splice(0, 0, routerPiece);
  }
  if (aiRouterPiece) {
    highlights.splice(1, 0, aiRouterPiece);
  }
  if (codePiece) {
    highlights.splice(3, 0, codePiece);
  }
  if (loopPiece) {
    highlights.splice(5, 0, loopPiece);
  }
  if (processInBatchesPiece) {
    highlights.splice(loopPiece ? 6 : 5, 0, processInBatchesPiece);
  }
  return [
    {
      title: t('Popular'),
      metadata: getPopularPieces(pieces, pinnedPieceNames),
    },
    {
      title: t('Highlights'),
      metadata: [...getPinnedPieces(pieces, pinnedPieceNames), ...highlights],
    },
  ];
}

function getApprovalCategories(
  pieces: StepMetadataWithSuggestions[],
): CategorizedStepMetadataWithSuggestions[] {
  const approvalPieces = APPROVAL_PIECES.flatMap(
    ({ pieceName, actionNames }): PieceStepMetadataWithSuggestions[] => {
      const piece = filterResultByPieceType(pieces).find(
        (candidate) =>
          candidate.type === FlowActionType.PIECE &&
          candidate.pieceName === pieceName,
      );
      const suggestedActions = (piece?.suggestedActions ?? []).filter(
        (action) => actionNames.includes(action.name),
      );
      return piece && suggestedActions.length > 0
        ? [{ ...piece, suggestedActions }]
        : [];
    },
  );
  return approvalPieces.length > 0
    ? [{ title: t('Approvals'), metadata: approvalPieces }]
    : [];
}

function getAppsCategories({
  pieces,
  pinnedPieceNames,
}: {
  pieces: StepMetadataWithSuggestions[];
  pinnedPieceNames: string[];
}): CategorizedStepMetadataWithSuggestions[] {
  const pinnedPieces = getPinnedPieces(pieces, pinnedPieceNames);
  const popularPieces = getPopularPieces(pieces, pinnedPieceNames);
  const appPieces = pieces.filter(
    (piece) =>
      !popularPieces.includes(piece) &&
      !pinnedPieces.includes(piece) &&
      isAppPiece(piece),
  );
  const highlights =
    pinnedPieces.length > 0
      ? [{ title: t('Highlights'), metadata: pinnedPieces }]
      : [];
  return [
    ...highlights,
    { title: t('Popular'), metadata: popularPieces.filter(isAppPiece) },
    { title: t('Apps'), metadata: appPieces },
  ];
}

function getCustomTabCategories({
  pieces,
  customTab,
}: {
  pieces: StepMetadataWithSuggestions[];
  customTab: PieceSelectorTabConfig | null;
}): CategorizedStepMetadataWithSuggestions[] {
  const flatCategory = {
    title: customTab?.title ?? t('All'),
    metadata: getPinnedPieces(pieces, customTab?.pieceNames ?? []),
  };
  const sectionCategories = (customTab?.sections ?? []).map((section) => ({
    title: section.title,
    metadata: getPinnedPieces(pieces, section.pieceNames),
  }));
  return [flatCategory, ...sectionCategories].filter(
    (category) => category.metadata.length > 0,
  );
}

export const pieceSearchUtils = {
  isFlowController,
  getAiAndAgentsPieces,
  isAiAndAgentPiece,
  isUtilityPiece,
  isAppPiece,
  getPinnedPieces,
  getPopularPieces,
  getHighlightedPieces,
  getTabCategories,
  POPULAR_PIECES_NAMES,
};
