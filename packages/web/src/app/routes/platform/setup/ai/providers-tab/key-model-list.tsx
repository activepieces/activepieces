import {
  AIProviderModel,
  AIProviderModelType,
  AIProviderWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Brain, Eye, LucideIcon, Search, Star, Wrench } from 'lucide-react';
import { MouseEvent, ReactNode, useId, useState } from 'react';

import { adminSurface } from '@/app/components/admin';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataTableSelectPopover } from '@/components/custom/data-table/data-table-select-popover';
import { InputWithIcon } from '@/components/custom/input-with-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ModelCapabilityIcons } from '@/features/agents/ai-model/model-capability-icons';
import { modelMeta } from '@/features/agents/ai-model/model-meta';
import { cn } from '@/lib/utils';

import { SelectedOnlyButton } from '../components/selected-only-button';

import { KeyAbility, KeyDefault } from './key-ability-chips';
import {
  keyModelFilters,
  ModelCapabilityFilter,
  ModelSort,
  ModelTypeTab,
} from './key-model-filters';
import { KeyModelSelection, keyModelSelection } from './key-model-selection';

export function KeyModelList({
  config,
  models,
  staleIds,
  tiersByModel,
  defaultJobs,
  selection,
  isLoading,
  isError,
  onRetry,
  action,
  onChange,
}: KeyModelListProps) {
  const switchId = useId();
  const [type, setType] = useState<ModelTypeTab>('all');
  const [search, setSearch] = useState('');
  const [capabilities, setCapabilities] = useState<ModelCapabilityFilter[]>([]);
  const [sort, setSort] = useState<ModelSort>('newest');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);

  const allModels = selection.modelScope === 'all';
  const lockedIds = [...tiersByModel.keys()];
  const alwaysOnIds = models
    .filter((model) => model.type === AIProviderModelType.EMBEDDING)
    .map((model) => model.id);
  const listedIds = models
    .map((model) => model.id)
    .filter((id) => !alwaysOnIds.includes(id));
  const isFixed = (modelId: string) =>
    lockedIds.includes(modelId) || alwaysOnIds.includes(modelId);
  const isOn = (modelId: string) =>
    alwaysOnIds.includes(modelId) ||
    keyModelSelection.isOn({ selection, modelId, lockedIds });
  const canSelect = (ids: string[]) => ids.some((id) => !isOn(id));
  const canClear = (ids: string[]) =>
    ids.some((id) => isOn(id) && !isFixed(id));
  const counts = keyModelFilters.typeCounts(models);
  const filtered = keyModelFilters.apply({
    models,
    type,
    search,
    capabilities,
    sort,
    selectedOnly,
    selectedIds: models.map((model) => model.id).filter(isOn),
  });
  const page = filtered.slice(0, shown);
  const shownIds = page
    .map((model) => model.id)
    .filter((id) => !alwaysOnIds.includes(id));
  const shownOnCount = shownIds.filter(isOn).length;
  const headerState =
    shownIds.length > 0 && shownOnCount === shownIds.length
      ? true
      : shownOnCount > 0
      ? 'indeterminate'
      : false;
  const onCount = models.filter((model) => isOn(model.id)).length;
  const providerName = modelMeta.providerInfoOf({
    provider: config.provider,
  }).name;

  const resetPaging = () => setShown(PAGE_SIZE);
  const selectIds = (ids: string[]) =>
    onChange(keyModelSelection.select({ selection, ids, lockedIds }));
  const clearIds = (ids: string[]) =>
    onChange(keyModelSelection.clear({ selection, ids, listedIds, lockedIds }));

  return (
    <div className={cn(adminSurface.card, 'flex flex-col overflow-hidden')}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-gray-6 p-4">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold text-gray-12">
            {t('Allowed models')}
          </h3>
          <span className="text-sm tabular-nums text-gray-11">
            {isLoading
              ? t('Loading models…')
              : isError
              ? null
              : t('{count} of {total}', {
                  count: onCount,
                  total: models.length,
                })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor={switchId}
            className="cursor-pointer text-sm text-gray-12"
          >
            {t('Add new {provider} models automatically', {
              provider: providerName,
            })}
          </label>
          <Switch
            id={switchId}
            checked={allModels}
            disabled={isLoading || isError}
            onCheckedChange={(on) =>
              onChange(
                keyModelSelection.setAutoAdd({ on, listedIds, lockedIds }),
              )
            }
          />
          {action}
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4">
        <Tabs
          value={type}
          onValueChange={(value) => {
            setType(typeTabOf(value));
            resetPaging();
          }}
        >
          <TabsList size="sm">
            {typeTabs().map(({ tab, label }) => (
              <TabsTrigger key={tab} value={tab} size="sm" className="gap-1.5">
                {label}
                <span className="tabular-nums text-gray-11">{counts[tab]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <InputWithIcon
            icon={<Search className="size-4 shrink-0 text-gray-11" />}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPaging();
            }}
            placeholder={t('Search models')}
            className="min-w-48 flex-1"
          />
          <DataTableSelectPopover
            title={t('Capabilities')}
            selectedValues={new Set(capabilities)}
            options={capabilityOptions()}
            className="rounded-md border-solid"
            handleFilterChange={(values) => {
              setCapabilities(CAPABILITIES.filter((c) => values.includes(c)));
              resetPaging();
            }}
          />
          <SelectedOnlyButton
            pressed={selectedOnly}
            onToggle={() => {
              setSelectedOnly(!selectedOnly);
              resetPaging();
            }}
          />
          <Select
            value={sort}
            onValueChange={(value) => {
              setSort(sortOf(value));
              resetPaging();
            }}
          >
            <SelectTrigger
              className="w-36 shrink-0 rounded-md border-gray-6 bg-gray-1 shadow-none"
              aria-label={t('Sort')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((option) => (
                <SelectItem key={option} value={option}>
                  {sortLabel(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div
        className={cn(
          ROW_GRID,
          'border-y border-gray-6 bg-gray-2 py-2 text-xs font-medium text-gray-11',
        )}
      >
        <Checkbox
          checked={headerState}
          disabled={isLoading || (!canSelect(shownIds) && !canClear(shownIds))}
          onCheckedChange={() =>
            headerState === true ? clearIds(shownIds) : selectIds(shownIds)
          }
          aria-label={t('Select all')}
        />
        <span>{t('Model')}</span>
        <span>{t('Type')}</span>
        <span className="hidden md:block">{t('Can do')}</span>
        <span className="hidden text-right md:block">{t('Context')}</span>
        <span className="hidden text-right whitespace-nowrap lg:block">
          {t('Input/1M')}
        </span>
        <span className="hidden text-right whitespace-nowrap lg:block">
          {t('Output/1M')}
        </span>
        <span className="hidden md:block">{t('Used as')}</span>
      </div>

      <div className="flex flex-col" data-testid="ai-provider-model-list">
        {isLoading &&
          [0, 1, 2].map((row) => (
            <div
              key={row}
              className={cn(
                ROW_GRID,
                'border-b border-gray-6 py-3 last:border-b-0',
              )}
            >
              <Skeleton className="size-4 rounded-sm" />
              <Skeleton className="h-3.5 w-40" />
            </div>
          ))}
        {!isLoading && isError && (
          <DataFetchErrorState entity={t('models')} onRetry={onRetry} />
        )}
        {!isLoading && !isError && filtered.length === 0 && (
          <p className="px-4 py-6 text-center text-sm text-gray-11">
            {models.length === 0
              ? t('No models found')
              : selectedOnly
              ? t('No model is selected yet.')
              : t('No model matches your search.')}
          </p>
        )}
        {!isLoading &&
          !isError &&
          page.map((model) => {
            const tierNames = tiersByModel.get(model.id);
            const locked = isFixed(model.id);
            return (
              <label
                key={model.id}
                data-testid="ai-provider-model-row"
                data-model-id={model.id}
                className={cn(
                  ROW_GRID,
                  'min-h-12 border-b border-gray-6 py-2.5 transition-colors last:border-b-0',
                  locked ? 'cursor-default' : 'cursor-pointer hover:bg-gray-3',
                )}
              >
                <Checkbox
                  checked={isOn(model.id)}
                  disabled={locked}
                  onCheckedChange={() =>
                    onChange(
                      keyModelSelection.toggle({
                        selection,
                        modelId: model.id,
                        listedIds,
                        lockedIds,
                      }),
                    )
                  }
                  aria-label={model.name}
                />
                <ModelName model={model} />
                <span>
                  <Badge variant="secondary">{typeLabel(model.type)}</Badge>
                </span>
                <span className="hidden md:block">
                  <ModelCapabilityIcons
                    provider={config.provider}
                    metadata={model.metadata}
                    modelType={model.type}
                  />
                </span>
                <span className="hidden text-right text-sm tabular-nums text-gray-12 md:block">
                  {contextOf(model)}
                </span>
                <span className="hidden text-right text-sm tabular-nums text-gray-12 lg:block">
                  {priceOf(model.metadata?.inputCostPerMillionTokens)}
                </span>
                <span className="hidden text-right text-sm tabular-nums text-gray-12 lg:block">
                  {priceOf(model.metadata?.outputCostPerMillionTokens)}
                </span>
                <span className="hidden min-w-0 flex-wrap gap-1 md:flex">
                  <UsedAs
                    stale={staleIds.includes(model.id)}
                    tierNames={tierNames}
                    alwaysOn={alwaysOnIds.includes(model.id)}
                    defaultFor={defaultJobs
                      .filter((job) => job.modelId === model.id)
                      .map((job) => job.ability)}
                  />
                </span>
              </label>
            );
          })}
        {filtered.length > page.length && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="m-2 self-start"
            onClick={() => setShown((current) => current + PAGE_SIZE)}
          >
            {t('Show {count} more', {
              count: Math.min(PAGE_SIZE, filtered.length - page.length),
            })}
          </Button>
        )}
      </div>
    </div>
  );
}

function ModelName({ model }: { model: AIProviderModel }) {
  const copyId = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    clipboardUtils.copy({ value: model.id }).catch(() => undefined);
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={copyId}
          className="min-w-0 cursor-copy truncate text-left text-sm font-medium text-gray-12"
          data-testid="ai-provider-model-name"
        >
          {model.name}
        </button>
      </TooltipTrigger>
      <TooltipContent className="flex flex-col gap-0.5">
        <span className="font-mono">{model.id}</span>
        <span className="text-gray-7">{t('Click to copy')}</span>
      </TooltipContent>
    </Tooltip>
  );
}

function UsedAs({
  stale,
  tierNames,
  alwaysOn,
  defaultFor,
}: {
  stale: boolean;
  tierNames: string[] | undefined;
  alwaysOn: boolean;
  defaultFor: KeyAbility[];
}) {
  if (
    !stale &&
    tierNames === undefined &&
    !alwaysOn &&
    defaultFor.length === 0
  ) {
    return <span className="text-sm text-gray-11">{EMPTY}</span>;
  }
  return (
    <>
      {stale && <Badge variant="warning">{t('Not offered anymore')}</Badge>}
      {defaultFor.map((ability) => (
        <Badge key={ability} variant="outline" className="gap-1">
          <Star className="size-3 fill-current text-warning-11" />
          {ability === 'embeddings'
            ? t('Embeddings default')
            : t('Images default')}
        </Badge>
      ))}
      {tierNames?.map((tier) => (
        <Badge key={tier} variant="info">
          {tier}
        </Badge>
      ))}
      {alwaysOn && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="outline">{t('Knowledge bases')}</Badge>
          </TooltipTrigger>
          <TooltipContent>
            {t('Knowledge bases can always use this model')}
          </TooltipContent>
        </Tooltip>
      )}
    </>
  );
}

function typeLabel(type: AIProviderModelType): string {
  switch (type) {
    case AIProviderModelType.TEXT:
      return t('Text');
    case AIProviderModelType.IMAGE:
      return t('Image');
    case AIProviderModelType.EMBEDDING:
      return t('Embedding');
  }
}

function typeTabs(): { tab: ModelTypeTab; label: string }[] {
  return [
    { tab: 'all', label: t('All') },
    { tab: 'text', label: t('Text') },
    { tab: 'image', label: t('Image') },
    { tab: 'embedding', label: t('Embedding') },
  ];
}

function typeTabOf(value: string): ModelTypeTab {
  return TYPE_TABS.find((tab) => tab === value) ?? 'all';
}

function contextOf(model: AIProviderModel): string {
  const tokens = model.metadata?.contextTokens;
  return tokens === undefined ? EMPTY : modelMeta.formatContext({ tokens });
}

function priceOf(perMillion: number | undefined): string {
  return perMillion === undefined
    ? EMPTY
    : modelMeta.formatPrice({ perMillion });
}

function sortOf(value: string): ModelSort {
  return SORTS.find((option) => option === value) ?? 'newest';
}

function sortLabel(sort: ModelSort): string {
  switch (sort) {
    case 'newest':
      return t('Newest');
    case 'cheapest':
      return t('Cheapest');
    case 'context':
      return t('Biggest context');
    case 'name':
      return t('Name');
  }
}

function capabilityOptions(): {
  label: string;
  value: ModelCapabilityFilter;
  icon: LucideIcon;
}[] {
  return CAPABILITIES.map((capability) => ({
    label: capabilityLabel(capability),
    value: capability,
    icon: CAPABILITY_ICONS[capability],
  }));
}

function capabilityLabel(capability: ModelCapabilityFilter): string {
  switch (capability) {
    case 'toolCalling':
      return t('Tool calling');
    case 'reasoning':
      return t('Reasoning');
    case 'vision':
      return t('Vision');
  }
}

const CAPABILITY_ICONS: Record<ModelCapabilityFilter, LucideIcon> = {
  toolCalling: Wrench,
  reasoning: Brain,
  vision: Eye,
};

const PAGE_SIZE = 20;

const EMPTY = '—';

const ROW_GRID =
  'grid grid-cols-[1rem_minmax(0,1fr)_5.5rem] items-center gap-x-3 px-4 md:grid-cols-[1rem_minmax(0,1fr)_5.5rem_5.5rem_4rem_8rem] lg:grid-cols-[1rem_minmax(0,1fr)_5.5rem_5.5rem_4rem_4.5rem_4.5rem_8rem]';

const TYPE_TABS: ModelTypeTab[] = ['all', 'text', 'image', 'embedding'];

const SORTS: ModelSort[] = ['newest', 'cheapest', 'context', 'name'];

const CAPABILITIES: ModelCapabilityFilter[] = [
  'toolCalling',
  'reasoning',
  'vision',
];

type KeyModelListProps = {
  config: AIProviderWithoutSensitiveData;
  models: AIProviderModel[];
  staleIds: string[];
  tiersByModel: Map<string, string[]>;
  defaultJobs: KeyDefault[];
  selection: KeyModelSelection;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  action?: ReactNode;
  onChange: (selection: KeyModelSelection) => void;
};
