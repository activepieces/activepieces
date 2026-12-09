import { isNil } from '@activepieces/core-utils';
import {
  FlowActionType,
  FlowTriggerType,
  TelemetryEventName,
} from '@activepieces/shared';
import { t } from 'i18next';
import { MoveLeft } from 'lucide-react';
import React from 'react';

import { useTelemetry } from '@/components/providers/telemetry-provider';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  PieceIcon,
  PieceSelectorItem,
  PieceSelectorOperation,
  StepMetadataWithSuggestions,
  pieceSelectorUtils,
  stepUtils,
  usePieceSearchContext,
} from '@/features/pieces';

import { useBuilderStateContext } from '../builder-hooks';

import GenericActionOrTriggerItem from './generic-piece-selector-item';
type PieceActionsOrTriggersListProps = {
  nested: boolean;
  stepMetadataWithSuggestions: StepMetadataWithSuggestions | null;
  operation: PieceSelectorOperation;
};
export const convertStepMetadataToPieceSelectorItems = (
  stepMetadataWithSuggestions: StepMetadataWithSuggestions,
): PieceSelectorItem[] => {
  switch (stepMetadataWithSuggestions.type) {
    case FlowActionType.PIECE: {
      const actions = pieceSelectorUtils.removeHiddenActions(
        stepMetadataWithSuggestions,
      );
      return actions.map((action) => ({
        actionOrTrigger: action,
        type: FlowActionType.PIECE,
        pieceMetadata: stepMetadataWithSuggestions,
      }));
    }
    case FlowTriggerType.PIECE: {
      const triggers = Object.values(
        stepMetadataWithSuggestions.suggestedTriggers ?? {},
      );
      return triggers.map((trigger) => ({
        actionOrTrigger: trigger,
        type: FlowTriggerType.PIECE,
        pieceMetadata: stepMetadataWithSuggestions,
      }));
    }
    case FlowActionType.CODE:
    case FlowActionType.LOOP_ON_ITEMS:
    case FlowActionType.PROCESS_IN_BATCHES:
    case FlowActionType.ROUTER:
    case FlowActionType.AI_ROUTER: {
      return stepUtils
        .coreActionsMetadata()
        .filter((step) => step.type === stepMetadataWithSuggestions.type);
    }
    default: {
      return [];
    }
  }
};

export const PieceActionsOrTriggersList: React.FC<
  PieceActionsOrTriggersListProps
> = ({ stepMetadataWithSuggestions, nested, operation }) => {
  const { capture } = useTelemetry();
  const { searchQuery } = usePieceSearchContext();
  const [handleAddingOrUpdatingStep] = useBuilderStateContext((state) => [
    state.handleAddingOrUpdatingStep,
  ]);
  if (isNil(stepMetadataWithSuggestions)) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-gray-11">
        <MoveLeft className="size-6 rtl:rotate-180" />
        <div className="text-sm">{t('Please select a piece first')}</div>
      </div>
    );
  }

  const actionsOrTriggers = convertStepMetadataToPieceSelectorItems(
    stepMetadataWithSuggestions,
  );
  const rows = actionsOrTriggers.map((item, index) => (
    <GenericActionOrTriggerItem
      key={index}
      item={item}
      layout={nested ? 'nested' : 'pane'}
      stepMetadataWithSuggestions={stepMetadataWithSuggestions}
      onClick={() => {
        if (
          item.type === FlowActionType.PIECE ||
          item.type === FlowTriggerType.PIECE
        ) {
          capture({
            name: TelemetryEventName.PIECE_SELECTOR_SEARCH,
            payload: {
              search: searchQuery,
              isTrigger: item.type === FlowTriggerType.PIECE,
              selectedActionOrTriggerName: item.actionOrTrigger.name,
            },
          });
        }

        handleAddingOrUpdatingStep({
          pieceSelectorItem: item,
          operation,
          selectStepAfter: true,
        });
      }}
    />
  ));
  if (nested) {
    return <div className="flex flex-col">{rows}</div>;
  }
  return (
    <ScrollArea className="h-full w-full" viewPortClassName="h-full">
      <div className="flex min-w-[350px] flex-col gap-1 p-2">
        <PieceActionsHeader
          step={stepMetadataWithSuggestions}
          count={actionsOrTriggers.length}
        />
        {rows}
      </div>
    </ScrollArea>
  );
};

const PieceActionsHeader = ({
  step,
  count,
}: {
  step: StepMetadataWithSuggestions;
  count: number;
}) => (
  <div className="flex items-center gap-3 px-2 pt-1 pb-2">
    <PieceIcon
      logoUrl={step.logoUrl}
      displayName={step.displayName}
      showTooltip={false}
      size="md"
      border
    />
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-sm font-medium text-gray-12">
        {step.displayName}
      </span>
      {step.type === FlowActionType.PIECE && (
        <span className="text-xs text-gray-11">
          {t('pieceActionCount', { count })}
        </span>
      )}
      {step.type === FlowTriggerType.PIECE && (
        <span className="text-xs text-gray-11">
          {t('pieceTriggerCount', { count })}
        </span>
      )}
    </div>
  </div>
);
