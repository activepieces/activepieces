import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  AppConnectionWithoutSensitiveData,
  FlowStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Boxes,
  Layers,
  Link2,
  ListFilter,
  Search,
  Sparkles,
  ToggleLeft,
  User,
  X,
} from 'lucide-react';
import { ReactNode } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Toggle } from '@/components/ui/toggle';

import {
  AutomationType,
  AutomationsFilters as Filters,
  AutomationsPageKind,
} from '../lib/types';

import { MultiSelectFilter } from './multi-select-filter';

export const AutomationsFilters = ({
  kind,
  searchInput,
  onSearchChange,
  filters,
  onStatusFilterChange,
  onConnectionFilterChange,
  onOwnerFilterChange,
  onTypeFilterChange,
  onMadeByAssistantChange,
  showTypes,
  showMadeByAssistant,
  spaceOptions,
  currentSpaceId,
  onSpaceFilterChange,
  ownerOptions,
  showOwner,
  connections,
  pieces,
  hasActiveFilters,
  onClearAllFilters,
  leading,
}: AutomationsFiltersProps) => {
  const connectionOptions = (connections ?? []).map((connection) => {
    const logoUrl = pieces?.find(
      (piece) => piece.name === connection.pieceName,
    )?.logoUrl;
    return {
      value: connection.externalId,
      label: connection.displayName,
      icon: logoUrl ? (
        <LogoPlate src={logoUrl} alt="" className="size-4 rounded-sm p-px" />
      ) : undefined,
    };
  });

  const spaceControl =
    spaceOptions.length > 1 ? (
      <MultiSelectFilter
        label={t('Space')}
        icon={<Boxes />}
        options={spaceOptions}
        selectedValues={
          filters.spaceFilter.length > 0
            ? filters.spaceFilter
            : [currentSpaceId]
        }
        onChange={(values) =>
          onSpaceFilterChange(
            values.length === 1 && values[0] === currentSpaceId ? [] : values,
          )
        }
        searchable
      />
    ) : null;

  const filterControls =
    kind === 'automations' ? (
      <>
        {spaceControl}
        {showTypes && (
          <MultiSelectFilter
            label={t('Type')}
            icon={<Layers />}
            options={[
              { value: 'flow', label: t('Flows') },
              { value: 'agent', label: t('Agents') },
            ]}
            selectedValues={filters.typeFilter}
            onChange={(values) =>
              onTypeFilterChange(values.filter(isAutomationType))
            }
          />
        )}
        <MultiSelectFilter
          label={t('Status')}
          icon={<ToggleLeft />}
          options={[
            { value: FlowStatus.ENABLED, label: t('On') },
            { value: FlowStatus.DISABLED, label: t('Off') },
          ]}
          selectedValues={filters.statusFilter}
          onChange={onStatusFilterChange}
        />
        {showOwner && (
          <MultiSelectFilter
            label={t('Owner')}
            icon={<User />}
            options={ownerOptions}
            selectedValues={filters.ownerFilter}
            onChange={onOwnerFilterChange}
            searchable
          />
        )}
        <MultiSelectFilter
          label={t('Connection')}
          icon={<Link2 />}
          options={connectionOptions}
          selectedValues={filters.connectionFilter}
          onChange={onConnectionFilterChange}
          searchable
        />
        {showMadeByAssistant && (
          <Toggle
            variant="outline"
            size="sm"
            pressed={filters.madeByAssistant}
            onPressedChange={onMadeByAssistantChange}
            className="justify-start data-[state=on]:border-gray-8 data-[state=on]:bg-gray-4"
          >
            <Sparkles />
            {t('Made by Assistant')}
          </Toggle>
        )}
      </>
    ) : (
      spaceControl
    );

  const activeCount =
    (filters.spaceFilter.length > 0 ? 1 : 0) +
    filters.typeFilter.length +
    (filters.madeByAssistant ? 1 : 0) +
    filters.statusFilter.length +
    filters.ownerFilter.length +
    filters.connectionFilter.length;

  return (
    <div className="flex min-h-12 flex-wrap items-center gap-2 py-2">
      {leading}
      <div className="relative min-w-0 flex-1 md:w-64 md:flex-none">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-11" />
        <Input
          data-testid="automations-search-input"
          type="search"
          aria-label={searchLabel(kind)}
          placeholder={searchLabel(kind)}
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          className="h-8 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
        />
        {searchInput && (
          <button
            type="button"
            aria-label={t('Clear search')}
            onClick={() => onSearchChange('')}
            className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-gray-11 hover:bg-gray-4 hover:text-gray-12"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {filterControls && (
        <>
          <div className="hidden min-w-0 flex-wrap items-center gap-2 md:flex">
            {filterControls}
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="md:hidden">
                <ListFilter />
                {activeCount > 0
                  ? t('Filters ({count})', { count: activeCount })
                  : t('Filters')}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="flex w-56 flex-col items-stretch gap-2 p-2 [&_button]:justify-start"
            >
              {filterControls}
            </PopoverContent>
          </Popover>
        </>
      )}
      {hasActiveFilters && (
        <Button
          variant="ghost"
          size="sm"
          className="text-gray-11"
          onClick={onClearAllFilters}
        >
          {t('Clear filters')}
        </Button>
      )}
    </div>
  );
};

type AutomationsFiltersProps = {
  kind: AutomationsPageKind;
  searchInput: string;
  onSearchChange: (value: string) => void;
  filters: Filters;
  onStatusFilterChange: (value: string[]) => void;
  onConnectionFilterChange: (value: string[]) => void;
  onOwnerFilterChange: (value: string[]) => void;
  onTypeFilterChange: (value: AutomationType[]) => void;
  onMadeByAssistantChange: (value: boolean) => void;
  showTypes: boolean;
  showMadeByAssistant: boolean;
  spaceOptions: { value: string; label: string }[];
  currentSpaceId: string;
  onSpaceFilterChange: (value: string[]) => void;
  ownerOptions: { value: string; label: string; icon?: ReactNode }[];
  showOwner: boolean;
  connections: AppConnectionWithoutSensitiveData[] | undefined;
  pieces: PieceMetadataModelSummary[] | undefined;
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;
  leading?: ReactNode;
};

function searchLabel(kind: AutomationsPageKind): string {
  return kind === 'table' ? t('Search tables') : t('Search automations');
}

function isAutomationType(value: string): value is AutomationType {
  return value === 'flow' || value === 'agent';
}
