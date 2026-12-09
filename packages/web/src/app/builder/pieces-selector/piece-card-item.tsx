import { useRef } from 'react';

import {
  PieceIcon,
  PieceSelectorOperation,
  StepMetadataWithSuggestions,
} from '@/features/pieces';
import { useIsMobile } from '@/hooks/use-mobile';
import { wait } from '@/lib/dom-utils';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';

import { PieceActionsOrTriggersList } from './piece-actions-or-triggers-list';

type PieceCardListItemProps = {
  pieceMetadata: StepMetadataWithSuggestions;
  searchQuery: string;
  operation: PieceSelectorOperation;
  isTemporaryDisabledUntilNextCursorMove: boolean;
};

const PieceCardListItem = ({
  pieceMetadata,
  searchQuery,
  operation,
  isTemporaryDisabledUntilNextCursorMove,
}: PieceCardListItemProps) => {
  const isMobile = useIsMobile();
  const showSuggestions = searchQuery.length > 0 || isMobile;
  const isMouseOver = useRef(false);
  const selectPieceMetatdata = async () => {
    if (isTemporaryDisabledUntilNextCursorMove || showSuggestions) {
      return;
    }
    isMouseOver.current = true;
    await wait(250);
    if (isMouseOver.current) {
      setSelectedPieceMetadataInPieceSelector(pieceMetadata);
    }
  };
  const [
    selectedPieceMetadataInPieceSelector,
    setSelectedPieceMetadataInPieceSelector,
  ] = useBuilderStateContext((state) => [
    state.selectedPieceMetadataInPieceSelector,
    state.setSelectedPieceMetadataInPieceSelector,
  ]);
  const selected =
    selectedPieceMetadataInPieceSelector?.displayName ===
      pieceMetadata.displayName && searchQuery.length === 0;
  return (
    <>
      <div
        className={cn(
          'flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-(--ease-ap-out)',
          {
            'bg-gray-3': selected,
            'cursor-pointer hover:bg-gray-3':
              !showSuggestions && !isTemporaryDisabledUntilNextCursorMove,
            'font-medium': showSuggestions,
          },
        )}
        onMouseEnter={selectPieceMetatdata}
        onMouseMove={selectPieceMetatdata}
        onClick={() => {
          if (!showSuggestions) {
            setSelectedPieceMetadataInPieceSelector(pieceMetadata);
          }
        }}
        onMouseLeave={() => {
          isMouseOver.current = false;
        }}
        id={pieceMetadata.displayName}
        data-testid={pieceMetadata.displayName}
      >
        <PieceIcon
          logoUrl={pieceMetadata.logoUrl}
          displayName={pieceMetadata.displayName}
          showTooltip={false}
          size="xs"
        />
        <span className="min-w-0 truncate">{pieceMetadata.displayName}</span>
      </div>

      {showSuggestions && (
        <PieceActionsOrTriggersList
          stepMetadataWithSuggestions={pieceMetadata}
          nested={true}
          operation={operation}
        />
      )}
    </>
  );
};

PieceCardListItem.displayName = 'PieceCardListItem';
export { PieceCardListItem };
