import {
  FlowActionType,
  FlowTriggerType,
  isComponentVisible,
  PieceSelectorConfig,
  PieceSetConfig,
  SuggestionType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { CheckCircle2Icon, LayoutGridIcon, PuzzleIcon } from 'lucide-react';
import { ReactNode, useMemo, useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { piecesHooks } from '../hooks/pieces-hooks';
import { PieceSelectorTabType } from '../stores/piece-selector-tabs-provider';
import { StepMetadataWithSuggestions } from '../types';
import { pieceSelectorCustomization } from '../utils/piece-selector-customization';
import { pieceSelectorPreviewUtils } from '../utils/piece-selector-preview-utils';

import { PieceIcon } from './piece-icon';

export const PieceSelectorPreview = ({
  config,
  pinnedPieces,
  pieceSetConfig,
  headerAction,
  className,
}: PieceSelectorPreviewProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTabKey, setSelectedTabKey] = useState<string | null>(null);
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>(null);
  const { pieces, isLoading, isError, refetch } = piecesHooks.usePieces({
    includeHidden: false,
    skipProjectFilter: true,
    suggestionType: SuggestionType.ACTION,
  });

  const tabs = pieceSelectorCustomization.buildResolvedTabs({
    availableBuiltinTabs: getBuiltinTabs(),
    config,
  });
  const activeTab =
    tabs.find((tab) => tab.key === selectedTabKey) ?? tabs[0] ?? null;

  const steps = useMemo(
    () =>
      pieceSelectorPreviewUtils.buildStepsMetadata({
        pieces: pieces ?? [],
        pieceSelection: pieceSetConfig?.pieces ?? null,
      }),
    [pieces, pieceSetConfig],
  );

  const groups = activeTab
    ? pieceSelectorPreviewUtils.buildGroups({
        tabType: activeTab.type,
        customTabId: activeTab.customTabId ?? null,
        config,
        steps,
        pinnedPieces,
        searchQuery,
      })
    : [];
  const visibleSteps = groups.flatMap((group) => group.metadata);
  const selectedStep =
    visibleSteps.find((step) => stepKey(step) === selectedStepKey) ??
    visibleSteps[0] ??
    null;

  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-(--admin-card-border) bg-(--admin-surface)',
        className,
      )}
    >
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
        <h2 className="text-base font-semibold text-gray-12">
          {t('What builders see')}
        </h2>
        {headerAction}
      </div>
      <div className="flex flex-col gap-3 border-b px-5 py-4">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t('Search')}
        />
        <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = !searchQuery && tab.key === activeTab?.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSearchQuery('');
                  setSelectedTabKey(tab.key);
                  setSelectedStepKey(null);
                }}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm text-gray-11 hover:bg-gray-3 [&_svg]:size-4',
                  active && 'bg-gray-3 font-medium text-gray-12',
                )}
              >
                {tab.icon}
                <span className="max-w-40 truncate">{tab.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex h-110 min-h-0">
        {isError ? (
          <DataFetchErrorState
            entity={t('pieces')}
            onRetry={async () => {
              await refetch();
            }}
            className="flex-1"
          />
        ) : isLoading ? (
          <PreviewSkeleton />
        ) : groups.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-gray-11">
            {searchQuery
              ? t('No pieces match your search')
              : t('No pieces in this tab')}
          </div>
        ) : (
          <>
            <div className="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto border-r p-2">
              {groups.map((group) => (
                <div key={group.title} className="flex flex-col gap-0.5">
                  <span className="px-2 py-1 text-xs text-gray-11">
                    {group.title}
                  </span>
                  {group.metadata.map((step) => (
                    <button
                      key={stepKey(step)}
                      type="button"
                      onClick={() => setSelectedStepKey(stepKey(step))}
                      className={cn(
                        'flex h-9 min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm text-gray-12 hover:bg-gray-3',
                        selectedStep &&
                          stepKey(selectedStep) === stepKey(step) &&
                          'bg-gray-3',
                      )}
                    >
                      <PieceIcon
                        logoUrl={step.logoUrl}
                        displayName={step.displayName}
                        showTooltip={false}
                        size="xs"
                      />
                      <span className="min-w-0 truncate">
                        {step.displayName}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5">
              {selectedStep && (
                <StepDetails
                  key={stepKey(selectedStep)}
                  step={selectedStep}
                  pieceSetConfig={pieceSetConfig}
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
}: {
  step: StepMetadataWithSuggestions;
  pieceSetConfig: PieceSetConfig | null;
}) => {
  const isPiece =
    step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE;
  const pieceName = isPiece ? step.pieceName : '';
  const { pieceModel, isLoading } = piecesHooks.usePiece({
    name: pieceName,
    enabled: isPiece,
  });
  const actions = pieceModel
    ? Object.values(pieceModel.actions).filter((action) =>
        isComponentVisible({
          selected: pieceSetConfig?.selectedActions[pieceName],
          name: action.name,
        }),
      )
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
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

const PreviewSkeleton = () => (
  <div className="flex flex-1">
    <div className="flex w-56 shrink-0 flex-col gap-2 border-r p-3">
      {Array.from({ length: 8 }).map((_, index) => (
        <Skeleton key={index} className="h-7 w-full" />
      ))}
    </div>
    <div className="flex flex-1 flex-col gap-3 p-5">
      {Array.from({ length: 5 }).map((_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  </div>
);

function stepKey(step: StepMetadataWithSuggestions): string {
  return step.type === FlowActionType.PIECE ||
    step.type === FlowTriggerType.PIECE
    ? step.pieceName
    : step.type;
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

type PieceSelectorPreviewProps = {
  config: PieceSelectorConfig | null;
  pinnedPieces: string[];
  pieceSetConfig: PieceSetConfig | null;
  headerAction?: ReactNode;
  className?: string;
};
