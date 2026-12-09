import { FlowActionType, FlowTriggerType } from '@activepieces/shared';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import {
  PieceIcon,
  PieceSelectorItem,
  StepMetadataWithSuggestions,
} from '@/features/pieces';
import { ACTION_CLASSIFICATION_BADGES } from '@/features/pieces/utils/action-classification';
import { cn } from '@/lib/utils';

type GenericActionOrTriggerItemProps = {
  item: PieceSelectorItem;
  layout: 'nested' | 'pane' | 'with-icon';
  stepMetadataWithSuggestions: StepMetadataWithSuggestions;
  onClick: () => void;
};

const getPieceSelectorItemInfo = (item: PieceSelectorItem) => {
  if (
    item.type === FlowActionType.PIECE ||
    item.type === FlowTriggerType.PIECE
  ) {
    return {
      displayName: item.actionOrTrigger.displayName,
      description: item.actionOrTrigger.description,
      classification: item.actionOrTrigger.classification,
    };
  }
  return {
    displayName: item.displayName,
    description: item.description,
    classification: undefined,
  };
};

const GenericActionOrTriggerItem = ({
  item,
  layout,
  stepMetadataWithSuggestions,
  onClick,
}: GenericActionOrTriggerItemProps) => {
  const pieceSelectorItemInfo = getPieceSelectorItemInfo(item);
  const description = pieceSelectorItemInfo.description.endsWith('.')
    ? pieceSelectorItemInfo.description.slice(0, -1)
    : pieceSelectorItemInfo.description;
  return (
    <div
      className={cn(
        'flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-3',
        layout === 'nested' ? 'h-12 pl-10.75' : 'py-2',
      )}
      onClick={onClick}
      data-testid={`action-or-trigger-${pieceSelectorItemInfo.displayName}`}
    >
      {layout === 'with-icon' && (
        <PieceIcon
          logoUrl={stepMetadataWithSuggestions.logoUrl}
          displayName={stepMetadataWithSuggestions.displayName}
          showTooltip={false}
          size="xs"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm text-gray-12">
            {pieceSelectorItemInfo.displayName}
          </span>
          {pieceSelectorItemInfo.classification && (
            <Badge variant="secondary" className="font-normal">
              {ACTION_CLASSIFICATION_BADGES[
                pieceSelectorItemInfo.classification
              ].label()}
            </Badge>
          )}
        </div>
        <TextWithTooltip tooltipMessage={description}>
          <div className="truncate text-xs text-gray-11">{description}</div>
        </TextWithTooltip>
      </div>
    </div>
  );
};

GenericActionOrTriggerItem.displayName = 'GenericActionOrTriggerItem';
export default GenericActionOrTriggerItem;
