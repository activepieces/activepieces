import { FlowOperationType } from '@activepieces/shared';
import { t } from 'i18next';

import { CardListItemSkeleton } from '@/components/custom/card-list';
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
    isError,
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
  if (isError) {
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
          nested={false}
          operation={operation}
        />
      </div>
    );
  }

  return (
    <ScrollArea className="h-full w-full">
      <div className="flex gap-2 p-2">
        {categories.map((category) => (
          <div key={category.title} className="flex w-1/2 min-w-0 flex-col">
            <div className="flex h-8 items-center px-2 text-xs font-medium text-gray-11">
              {category.title}
            </div>
            {category.metadata.map((pieceMetadata) => (
              <div
                className="flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-3"
                key={pieceMetadata.displayName}
                onClick={() => setSelectedPieceInExplore(pieceMetadata)}
                data-testid={`piece-selector-explore-${pieceMetadata.displayName}`}
              >
                <PieceIcon
                  logoUrl={pieceMetadata.logoUrl}
                  displayName={pieceMetadata.displayName}
                  showTooltip={false}
                  size="xs"
                />
                <span className="min-w-0 truncate">
                  {pieceMetadata.displayName}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
};

export { ExploreTabContent };
