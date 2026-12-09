import { isNil } from '@activepieces/core-utils';
import { FlowActionType, FlowOperationType } from '@activepieces/shared';

import { CardListItemSkeleton } from '@/components/custom/card-list';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  piecesHooks,
  PieceSelectorTabType,
  usePieceSelectorTabs,
  PieceSelectorOperation,
  stepUtils,
} from '@/features/pieces';

import { useBuilderStateContext } from '../builder-hooks';

import GenericActionOrTriggerItem from './generic-piece-selector-item';

const APPROVAL_PIECES_CONFIG = [
  {
    pieceName: '@activepieces/piece-slack',
    approvalActionNames: [
      'request_approval_message',
      'request_approval_direct_message',
    ],
  },
  {
    pieceName: '@activepieces/piece-discord',
    approvalActionNames: ['request_approval_message'],
  },
  {
    pieceName: '@activepieces/piece-microsoft-teams',
    approvalActionNames: [
      'request_approval_direct_message',
      'request_approval_in_channel',
    ],
  },
  {
    pieceName: '@activepieces/piece-microsoft-outlook',
    approvalActionNames: ['request_approval_in_mail'],
  },
  {
    pieceName: '@activepieces/piece-gmail',
    approvalActionNames: ['request_approval_in_mail'],
  },
  {
    pieceName: '@activepieces/piece-telegram-bot',
    approvalActionNames: ['request_approval_message'],
  },
];

const ApprovalsTabContent = ({
  operation,
}: {
  operation: PieceSelectorOperation;
}) => {
  const { selectedTab } = usePieceSelectorTabs();
  const [handleAddingOrUpdatingStep] = useBuilderStateContext((state) => [
    state.handleAddingOrUpdatingStep,
  ]);

  const pieceQueries = piecesHooks.useMultiplePieces({
    names: APPROVAL_PIECES_CONFIG.map((config) => config.pieceName),
  });

  const isLoading = pieceQueries.some((query) => query.isLoading);
  const allPiecesLoaded = pieceQueries.every(
    (query) => query.isSuccess && !isNil(query.data),
  );

  if (
    selectedTab !== PieceSelectorTabType.APPROVALS ||
    ![FlowOperationType.ADD_ACTION, FlowOperationType.UPDATE_ACTION].includes(
      operation.type,
    )
  ) {
    return null;
  }

  if (isLoading || !allPiecesLoaded) {
    return (
      <div className="flex flex-col gap-2 w-full p-2">
        <CardListItemSkeleton numberOfCards={3} withCircle={false} />
      </div>
    );
  }

  const allApprovalActions = pieceQueries.flatMap((query) => {
    if (!query.data) return [];

    const config = APPROVAL_PIECES_CONFIG.find(
      (config) => config.pieceName === query.data.name,
    );
    if (isNil(config)) return [];
    const pieceMetadata = stepUtils.mapPieceToMetadata({
      piece: query.data,
      type: 'action',
    });

    return config.approvalActionNames
      .map((actionName) => {
        const action = query.data.actions[actionName];
        if (!action) return null;
        return {
          action,
          pieceMetadata,
        };
      })
      .filter((item) => !isNil(item));
  });

  return (
    <ScrollArea className="h-full w-full">
      <div className="flex flex-col gap-1 p-2">
      {allApprovalActions.map((item) => (
        <GenericActionOrTriggerItem
          key={`${item.pieceMetadata.pieceName}-${item.action.name}`}
          item={{
            actionOrTrigger: item.action,
            type: FlowActionType.PIECE,
            pieceMetadata: item.pieceMetadata,
          }}
          layout="with-icon"
          stepMetadataWithSuggestions={{
            ...item.pieceMetadata,
            suggestedActions: [item.action],
            suggestedTriggers: [],
          }}
          onClick={() => {
            handleAddingOrUpdatingStep({
              pieceSelectorItem: {
                actionOrTrigger: item.action,
                type: FlowActionType.PIECE,
                pieceMetadata: item.pieceMetadata,
              },
              operation,
              selectStepAfter: true,
            });
          }}
        />
      ))}
      </div>
    </ScrollArea>
  );
};

export { ApprovalsTabContent };
