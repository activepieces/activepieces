import {
  ApEnvironment,
  ApFlagId,
  FlowActionType,
  FlowTriggerType,
  isComponentVisible,
  PieceSelectorConfig,
  PieceSet,
  PieceSetConfig,
  SuggestionType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { CheckCircle2Icon, LayoutGridIcon, PuzzleIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn } from '@/lib/utils';

import { piecesHooks } from '../hooks/pieces-hooks';
import { PieceSelectorTabType } from '../stores/piece-selector-tabs-provider';
import { StepMetadataWithSuggestions } from '../types';
import { pieceSelectorCustomization } from '../utils/piece-selector-customization';
import { pieceSelectorPreviewUtils } from '../utils/piece-selector-preview-utils';

import { PieceIcon } from './piece-icon';
import {
  PieceSelectorEmptyTab,
  PieceSelectorGroupList,
} from './piece-selector-group-list';
import { PieceSelectorTabStrip } from './piece-selector-tab-strip';
import { PieceSelectorEdit } from './piece-selector-types';

export const PieceSelector = ({
  config,
  pinnedPieces,
  previewPieceSet,
  edit,
  className,
}: PieceSelectorProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTabKey, setSelectedTabKey] = useState<string | null>(null);
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>(null);
  const [newSectionId, setNewSectionId] = useState<string | null>(null);
  const { pieces, isLoading, isError, refetch } = piecesHooks.usePieces({
    includeHidden: false,
    skipProjectFilter: true,
    suggestionType: SuggestionType.ACTION,
  });
  const { data: environment } = flagsHooks.useFlag<ApEnvironment>(
    ApFlagId.ENVIRONMENT,
  );
  const { pieces: allPieces } = piecesHooks.usePieces({
    includeHidden: true,
    skipProjectFilter: true,
    enabled: !!edit,
  });

  const tabs = pieceSelectorCustomization.buildResolvedTabs({
    availableBuiltinTabs: getBuiltinTabs(),
    config,
    includeHidden: !!edit,
  });
  const activeTab =
    tabs.find((tab) => tab.key === selectedTabKey) ?? tabs[0] ?? null;
  const searching = searchQuery.trim().length > 0;

  const steps = useMemo(
    () => pieceSelectorPreviewUtils.buildStepsMetadata(pieces ?? []),
    [pieces],
  );
  const stepsByName = useMemo(
    () =>
      new Map(
        (allPieces ?? []).map((piece) => [
          piece.name,
          pieceSelectorPreviewUtils.pieceToStep(piece),
        ]),
      ),
    [allPieces],
  );

  const groups = activeTab
    ? pieceSelectorPreviewUtils.buildGroups({
        tabType: activeTab.type,
        customTabId: activeTab.customTabId ?? null,
        config,
        steps,
        pinnedPieces,
        searchQuery,
        environment,
      })
    : [];
  const visibleSteps = groups.flatMap((group) => group.metadata);
  const selectedStep =
    (selectedStepKey &&
      (visibleSteps.find((step) => stepKey(step) === selectedStepKey) ??
        stepsByName.get(selectedStepKey))) ||
    visibleSteps[0] ||
    null;
  const listEdit = edit && {
    ...edit,
    pinnedPieces,
    pieces: allPieces ?? [],
    stepsByName,
    newSectionId,
    onSectionAdded: setNewSectionId,
  };
  const emptyCustomTab =
    listEdit &&
    !searching &&
    activeTab?.config?.kind === 'CUSTOM' &&
    (activeTab.config.pieceNames ?? []).length === 0 &&
    (activeTab.config.sections ?? []).length === 0
      ? activeTab.config
      : null;

  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-xl border bg-(--admin-surface)',
        className,
      )}
    >
      <div className="flex flex-col gap-3 border-b p-4 pb-3">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t('Search')}
        />
        <PieceSelectorTabStrip
          tabs={tabs}
          activeKey={searching ? null : activeTab?.key ?? null}
          onSelect={(key) => {
            setSearchQuery('');
            setSelectedTabKey(key);
            setSelectedStepKey(null);
            setNewSectionId(null);
          }}
          edit={edit}
        />
      </div>
      <div className="flex min-h-0 flex-1">
        {isError ? (
          <DataFetchErrorState
            entity={t('pieces')}
            onRetry={async () => {
              await refetch();
            }}
            className="flex-1"
          />
        ) : isLoading ? (
          <SelectorSkeleton />
        ) : emptyCustomTab && listEdit ? (
          <PieceSelectorEmptyTab tab={emptyCustomTab} edit={listEdit} />
        ) : groups.length === 0 && !listEdit ? (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-gray-11">
            {searching
              ? t('No pieces match your search')
              : t('No pieces in this tab')}
          </div>
        ) : (
          <>
            <div className="flex min-h-0 w-75 shrink-0 flex-col border-r">
              <PieceSelectorGroupList
                tab={searching ? null : activeTab}
                groups={groups}
                edit={searching ? undefined : listEdit}
                selectedKey={selectedStep ? stepKey(selectedStep) : null}
                onSelectStep={setSelectedStepKey}
                previewPieceSet={previewPieceSet}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col overflow-y-auto px-7 py-6">
              {selectedStep && (
                <StepDetails
                  key={stepKey(selectedStep)}
                  step={selectedStep}
                  pieceSetConfig={previewPieceSet?.config ?? null}
                  onlySuggestedActions={
                    !searching &&
                    activeTab?.type === PieceSelectorTabType.APPROVALS
                  }
                />
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};

const StepDetails = ({
  step,
  pieceSetConfig,
  onlySuggestedActions,
}: {
  step: StepMetadataWithSuggestions;
  pieceSetConfig: PieceSetConfig | null;
  onlySuggestedActions: boolean;
}) => {
  const isPiece =
    step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE;
  const pieceName = isPiece ? step.pieceName : '';
  const { pieceModel, isLoading } = piecesHooks.usePiece({
    name: pieceName,
    enabled: isPiece,
  });
  const actions = pieceModel
    ? Object.values(pieceModel.actions).filter(
        (action) =>
          isComponentVisible({
            selected: pieceSetConfig?.selectedActions[pieceName],
            name: action.name,
          }) &&
          (!onlySuggestedActions ||
            ('suggestedActions' in step
              ? step.suggestedActions ?? []
              : []
            ).some(({ name }) => name === action.name)),
      )
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <PieceIcon
          logoUrl={step.logoUrl}
          displayName={step.displayName}
          showTooltip={false}
          size="lg"
          border
        />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-base font-medium text-gray-12">
            {step.displayName}
          </span>
          {isPiece && pieceModel && (
            <span className="text-xs text-gray-11">
              {t('{count, plural, =1 {1 action} other {# actions}}', {
                count: actions.length,
              })}
            </span>
          )}
        </div>
      </div>
      {!isPiece && <p className="text-sm text-gray-11">{step.description}</p>}
      {isPiece && isLoading && (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      )}
      {isPiece && !isLoading && (
        <div className="flex flex-col divide-y divide-gray-6">
          {actions.map((action) => (
            <div key={action.name} className="flex flex-col gap-0.5 py-2.5">
              <span className="text-sm text-gray-12">{action.displayName}</span>
              <TextWithTooltip tooltipMessage={action.description}>
                <p className="truncate text-xs text-gray-11">
                  {action.description}
                </p>
              </TextWithTooltip>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const SelectorSkeleton = () => (
  <div className="flex flex-1">
    <div className="flex w-75 shrink-0 flex-col gap-2 border-r p-3">
      {Array.from({ length: 8 }).map((_, index) => (
        <Skeleton key={index} className="h-7 w-full" />
      ))}
    </div>
    <div className="flex flex-1 flex-col gap-3 px-7 py-6">
      {Array.from({ length: 5 }).map((_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  </div>
);

function stepKey(step: StepMetadataWithSuggestions): string {
  return 'pieceName' in step ? step.pieceName : step.type;
}

function getBuiltinTabs() {
  return [
    {
      value: PieceSelectorTabType.EXPLORE,
      name: t('Explore'),
      icon: <LayoutGridIcon className="size-5" />,
    },
    {
      value: PieceSelectorTabType.AI_AND_AGENTS,
      name: t('AI & Agents'),
      icon: pieceSelectorCustomization.renderIcon('Sparkles'),
    },
    {
      value: PieceSelectorTabType.APPS,
      name: t('Apps'),
      icon: <PuzzleIcon className="size-5" />,
    },
    {
      value: PieceSelectorTabType.UTILITY,
      name: t('Utility'),
      icon: pieceSelectorCustomization.renderIcon('Wrench'),
    },
    {
      value: PieceSelectorTabType.APPROVALS,
      name: t('Approvals'),
      icon: <CheckCircle2Icon className="size-5" />,
    },
  ];
}

type PieceSelectorProps = {
  config: PieceSelectorConfig | null;
  pinnedPieces: string[];
  previewPieceSet: PieceSet | null;
  edit?: PieceSelectorEdit;
  className?: string;
};
