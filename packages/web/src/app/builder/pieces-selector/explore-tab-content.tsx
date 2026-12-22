import { FlowOperationType } from '@activepieces/shared';
import { t } from 'i18next';

import {
  CardListItem,
  CardListItemSkeleton,
} from '@/components/custom/card-list';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  PieceIcon,
  piecesHooks,
  PieceSelectorTabType,
  usePieceSelectorTabs,
  PieceSelectorOperation,
  pieceSelectorUtils,
} from '@/features/pieces';

import { useBuilderStateContext } from '../builder-hooks';

import { PieceActionsOrTriggersList } from './piece-actions-or-triggers-list';

const ExploreTabContent = ({
  operation,
}: {
  operation: PieceSelectorOperation;
}) => {
  const { selectedTab, selectedPieceInExplore, setSelectedPieceInExplore } =
    usePieceSelectorTabs();
  const flowVersion = useBuilderStateContext((state) => state.flowVersion);
  const {
    data: categories,
    isLoading: isLoadingPieces,
    isLoadingError,
    refetch,
  } = piecesHooks.usePiecesSearch({
    shouldCaptureEvent: false,
    searchQuery: '',
    type:
      operation.type === FlowOperationType.UPDATE_TRIGGER
        ? 'trigger'
        : 'action',
    hiddenStepTypes: pieceSelectorUtils.getHiddenStepTypes({
      operation,
      flowVersion,
    }),
  });
  if (selectedTab !== PieceSelectorTabType.EXPLORE) {
    return null;
  }
  if (isLoadingError) {
    return (
      <ScrollArea className="h-full w-full">
        <DataFetchErrorState
          entity={t('pieces')}
          onRetry={refetch}
          className="py-6"
        />
      </ScrollArea>
    );
  }
  if (isLoadingPieces) {
    return (
      <div className="flex flex-col gap-2 w-full">
        <CardListItemSkeleton numberOfCards={2} withCircle={false} />
      </div>
    );
  }

  if (selectedPieceInExplore) {
    return (
      <div className="w-full">
        <PieceActionsOrTriggersList
          stepMetadataWithSuggestions={selectedPieceInExplore}
          hidePieceIconAndDescription={false}
          operation={operation}
        />
      </div>
    );
  }

  return (
    <ScrollArea className="h-full w-full">
      <div className="flex  p-2  ">
        {categories.map((category) => (
          <div key={category.title} className="flex w-[50%] flex-col gap-0.5 ">
            <div className="text-sm text-gray-11 mb-1.5">{category.title}</div>

            {category.metadata.map((pieceMetadata) => (
              <CardListItem
                className="rounded-md py-3"
                key={pieceMetadata.displayName}
                onClick={() => setSelectedPieceInExplore(pieceMetadata)}
                data-testid={`piece-selector-explore-${pieceMetadata.displayName}`}
              >
                <div className="flex gap-2 items-center h-full">
                  <PieceIcon
                    logoUrl={pieceMetadata.logoUrl}
                    displayName={pieceMetadata.displayName}
                    showTooltip={false}
                    size={'sm'}
                  />
                  <div className="grow h-full flex items-center text-sm">
                    {pieceMetadata.displayName}
                  </div>
                </div>{' '}
              </CardListItem>
            ))}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
};

export { ExploreTabContent };
