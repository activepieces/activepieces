import { TableV2FieldResponse, TableV2SortOrder } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ListFilterIcon,
  ListFilterPlusIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { tablesV2UiHooks, ViewPopover } from '../hooks/tables-v2-ui-hooks';
import { tableV2Filters } from '../lib/table-v2-filters';

import { TableV2FieldPicker } from './table-v2-field-picker';
import { TableV2FieldVisibilityPanel } from './table-v2-field-visibility-panel';
import { TableV2FilterChips, ViewChip } from './table-v2-filter-chips';
import { TableV2SortList } from './table-v2-sort-list';

export function TableV2ViewBar({ heading }: TableV2ViewBarProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const { hiddenFieldExternalIds } =
    tablesV2UiHooks.useHiddenFieldExternalIds();
  const [
    viewFilters,
    changeViewSettings,
    shownPopover,
    openViewPopover,
    openFilter,
    closeViewPopover,
  ] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.viewSettings.filters,
    state.changeViewSettings,
    state.shownPopover,
    state.openViewPopover,
    state.openFilter,
    state.closeViewPopover,
  ]);
  const { simple: filters, advanced: advancedFilter } = viewFilters;
  const { sort, setSort } = tablesV2UiHooks.useSort();
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));
  const unfilteredFields = fields.filter(
    (field) =>
      !filters.some((filter) => filter.fieldExternalId === field.externalId),
  );
  const hasFilters = filters.length > 0 || advancedFilter !== null;
  const showChipRow = sort.length > 0 || hasFilters;

  function addFilter(field: TableV2FieldResponse) {
    changeViewSettings({
      filters: {
        simple: [...filters, tableV2Filters.createEmptyFilter(field)],
        advanced: advancedFilter,
      },
    });
    openFilter(field.externalId);
  }

  function addAdvancedFilter() {
    const [firstField] = fields;
    if (firstField) {
      changeViewSettings({
        filters: {
          simple: filters,
          advanced: tableV2Filters.createEmptyFilterGroup(firstField),
        },
      });
      openViewPopover(ViewPopover.ADVANCED_FILTER);
    }
  }

  const filterPicker = (
    <>
      <TableV2FieldPicker
        fields={unfilteredFields}
        placeholder={t('Filter by…')}
        onPick={addFilter}
      />
      {advancedFilter === null && (
        <div className="border-t border-gray-5 p-1">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-gray-11"
            data-testid="table-v2-add-advanced-filter-button"
            onClick={addAdvancedFilter}
          >
            <ListFilterPlusIcon />
            {t('Add advanced filter')}
          </Button>
        </div>
      )}
    </>
  );

  function addFirstSort(field: TableV2FieldResponse) {
    setSort([
      { fieldExternalId: field.externalId, order: TableV2SortOrder.ASC },
    ]);
    openViewPopover(ViewPopover.SORT_LIST);
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2">
        {heading}
        <div className="ms-auto flex items-center gap-0.5">
          <Popover
            open={shownPopover === ViewPopover.FILTER_PICKER}
            onOpenChange={(open) =>
              open
                ? openViewPopover(ViewPopover.FILTER_PICKER)
                : closeViewPopover()
            }
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    variant={hasFilters ? 'basic' : 'ghost'}
                    size="icon-sm"
                    aria-label={t('Filter')}
                    data-testid="table-v2-filter-button"
                  >
                    <ListFilterIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{t('Filter')}</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" className="w-64 p-0">
              {filterPicker}
            </PopoverContent>
          </Popover>
          <Popover
            open={shownPopover === ViewPopover.SORT_PICKER}
            onOpenChange={(open) =>
              open
                ? openViewPopover(
                    sort.length > 0
                      ? ViewPopover.SORT_LIST
                      : ViewPopover.SORT_PICKER,
                  )
                : closeViewPopover()
            }
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    variant={sort.length > 0 ? 'basic' : 'ghost'}
                    size="icon-sm"
                    aria-label={t('Sort')}
                    data-testid="table-v2-sort-button"
                  >
                    <ArrowUpDownIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{t('Sort')}</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" className="w-64 p-0">
              <TableV2FieldPicker
                fields={fields}
                placeholder={t('Sort by…')}
                onPick={addFirstSort}
              />
            </PopoverContent>
          </Popover>
          <Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    variant={
                      hiddenFieldExternalIds.length > 0 ? 'basic' : 'ghost'
                    }
                    size="icon-sm"
                    aria-label={t('Field visibility')}
                    data-testid="table-v2-field-visibility-button"
                  >
                    <SlidersHorizontalIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{t('Show or hide fields')}</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" className="w-64 p-0">
              <TableV2FieldVisibilityPanel />
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <Collapsible open={showChipRow}>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            {sort.length > 0 && (
              <>
                <Popover
                  open={shownPopover === ViewPopover.SORT_LIST}
                  onOpenChange={(open) =>
                    open
                      ? openViewPopover(ViewPopover.SORT_LIST)
                      : closeViewPopover()
                  }
                >
                  <PopoverTrigger asChild>
                    <ViewChip isActive data-testid="table-v2-sort-chip">
                      {sort.length === 1 ? (
                        <>
                          {sort[0].order === TableV2SortOrder.DESC ? (
                            <ArrowDownIcon />
                          ) : (
                            <ArrowUpIcon />
                          )}
                          <span className="truncate">
                            {fieldById.get(sort[0].fieldExternalId)?.name}
                          </span>
                        </>
                      ) : (
                        <>
                          <ArrowUpDownIcon />
                          {t('{count} sorts', { count: sort.length })}
                        </>
                      )}
                      <ChevronDownIcon />
                    </ViewChip>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <TableV2SortList
                      sort={sort}
                      onSortChange={setSort}
                      onDeleteAll={() => {
                        closeViewPopover();
                        setSort([]);
                      }}
                    />
                  </PopoverContent>
                </Popover>
                <Separator orientation="vertical" className="mx-1 h-5" />
              </>
            )}
            <TableV2FilterChips
              filters={filters}
              advancedFilter={advancedFilter}
              onFiltersChange={(simple) =>
                changeViewSettings({
                  filters: { simple, advanced: advancedFilter },
                })
              }
              onViewFiltersChange={(nextViewFilters) =>
                changeViewSettings({ filters: nextViewFilters })
              }
            />
            {(unfilteredFields.length > 0 || advancedFilter === null) && (
              <Popover
                open={shownPopover === ViewPopover.ADD_FILTER}
                onOpenChange={(open) =>
                  open
                    ? openViewPopover(ViewPopover.ADD_FILTER)
                    : closeViewPopover()
                }
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-gray-11"
                    data-testid="table-v2-add-filter-button"
                  >
                    <PlusIcon />
                    {t('Filter')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64 p-0">
                  {filterPicker}
                </PopoverContent>
              </Popover>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

type TableV2ViewBarProps = {
  heading: React.ReactNode;
};
