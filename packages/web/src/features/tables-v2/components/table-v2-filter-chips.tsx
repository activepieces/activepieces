import {
  FieldType,
  TableV2FieldResponse,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { ChevronDownIcon, ListFilterIcon } from 'lucide-react';
import * as React from 'react';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

import { tablesV2UiHooks, ViewPopover } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import {
  FilterValueKind,
  tableV2Filters,
  TableV2ViewFilter,
  TableV2ViewFilterGroup,
  TableV2ViewFilters,
} from '../lib/table-v2-filters';

import { TableV2AdvancedFilterEditor } from './table-v2-advanced-filter';
import { TableV2FilterEditor } from './table-v2-filter-editor';

export function TableV2FilterChips({
  filters,
  advancedFilter,
  onFiltersChange,
  onViewFiltersChange,
}: TableV2FilterChipsProps) {
  const [
    shownPopover,
    shownFilterFieldExternalId,
    openViewPopover,
    openFilter,
    closeViewPopover,
  ] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.shownPopover,
    state.shownFilterFieldExternalId,
    state.openViewPopover,
    state.openFilter,
    state.closeViewPopover,
  ]);
  const fields = tablesV2UiHooks.useLoadedFields();
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));

  function moveToAdvancedFilter(filter: TableV2ViewFilter) {
    onViewFiltersChange({
      simple: filters.filter(
        (other) => other.fieldExternalId !== filter.fieldExternalId,
      ),
      advanced: {
        operator: advancedFilter?.operator ?? TableV2FilterGroupOperator.AND,
        items: [...(advancedFilter?.items ?? []), filter],
      },
    });
    openViewPopover(ViewPopover.ADVANCED_FILTER);
  }

  return (
    <>
      {advancedFilter !== null && (
        <Popover
          open={shownPopover === ViewPopover.ADVANCED_FILTER}
          onOpenChange={(open) =>
            open
              ? openViewPopover(ViewPopover.ADVANCED_FILTER)
              : closeViewPopover()
          }
        >
          <PopoverTrigger asChild>
            <ViewChip
              isActive={tableV2Filters
                .listGroupFilters(advancedFilter)
                .some(tableV2Filters.isComplete)}
              data-testid="table-v2-advanced-filter-chip"
            >
              <ListFilterIcon />
              {t('{count, plural, =1 {1 rule} other {# rules}}', {
                count: tableV2Filters.listGroupFilters(advancedFilter).length,
              })}
              <ChevronDownIcon />
            </ViewChip>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-auto p-0"
            onFocusOutside={(event) => event.preventDefault()}
          >
            <ScrollArea viewPortClassName="max-h-[calc(var(--radix-popover-content-available-height)-2px)]">
              <TableV2AdvancedFilterEditor
                advancedFilter={advancedFilter}
                onChange={(advanced) =>
                  onViewFiltersChange({ simple: filters, advanced })
                }
                onDelete={() => {
                  closeViewPopover();
                  onViewFiltersChange({ simple: filters, advanced: null });
                }}
              />
            </ScrollArea>
          </PopoverContent>
        </Popover>
      )}
      {filters.map((filter) => {
        const field = fieldById.get(filter.fieldExternalId);
        if (!field) {
          return null;
        }
        return (
          <Popover
            key={filter.fieldExternalId}
            open={
              shownPopover === ViewPopover.FILTER &&
              shownFilterFieldExternalId === filter.fieldExternalId
            }
            onOpenChange={(open) => {
              if (!open) {
                closeViewPopover();
                return;
              }
              openFilter(filter.fieldExternalId);
            }}
          >
            <PopoverTrigger asChild>
              <ViewChip
                isActive={tableV2Filters.isComplete(filter)}
                data-testid="table-v2-filter-chip"
              >
                <FilterChipLabel filter={filter} field={field} />
                <ChevronDownIcon />
              </ViewChip>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0">
              <TableV2FilterEditor
                field={field}
                filter={filter}
                onChange={(nextFilter) =>
                  onFiltersChange(
                    filters.map((other) =>
                      other.fieldExternalId === filter.fieldExternalId
                        ? nextFilter
                        : other,
                    ),
                  )
                }
                onAddToAdvancedFilter={() => moveToAdvancedFilter(filter)}
                onDelete={() => {
                  closeViewPopover();
                  onFiltersChange(
                    filters.filter(
                      (other) =>
                        other.fieldExternalId !== filter.fieldExternalId,
                    ),
                  );
                }}
              />
            </PopoverContent>
          </Popover>
        );
      })}
    </>
  );
}

export function ViewChip({ isActive, ...props }: ViewChipProps) {
  return (
    <button
      type="button"
      className={cn(
        'flex h-7 max-w-80 items-center gap-1 rounded-full px-2.5 text-sm whitespace-nowrap transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0',
        isActive
          ? 'bg-accent-3 text-accent-11 hover:bg-accent-4'
          : 'text-gray-11 hover:bg-gray-3',
      )}
      {...props}
    />
  );
}

function FilterChipLabel({
  filter,
  field,
}: {
  filter: TableV2ViewFilter;
  field: TableV2FieldResponse;
}) {
  const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
  if (!tableV2Filters.isComplete(filter)) {
    return (
      <>
        <FieldIcon />
        <span className="truncate">{field.name}</span>
      </>
    );
  }
  return (
    <>
      <FieldIcon />
      <span className="truncate">
        <span className="font-medium">{field.name}</span>
        {filterChipCondition({ filter, field })}
      </span>
    </>
  );
}

function filterChipCondition({
  filter,
  field,
}: {
  filter: TableV2ViewFilter;
  field: TableV2FieldResponse;
}): string {
  const operatorLabel = tableV2Filters.filterOperatorLabel({
    operator: filter.operator,
    fieldType: field.type,
  });
  const valueKind = tableV2Filters.findOperatorValueKind(filter.operator);
  if (valueKind === FilterValueKind.NONE) {
    return `: ${operatorLabel}`;
  }
  const valueText = Array.isArray(filter.value)
    ? filter.value.join(', ')
    : (field.type === FieldType.DATE || field.type === FieldType.DATETIME) &&
      typeof filter.value === 'string'
    ? dayjs(filter.value).format('MMM D')
    : filter.value ?? '';
  if (field.type === FieldType.NUMBER) {
    return ` ${operatorLabel} ${valueText}`;
  }
  const isPlainIs =
    filter.operator === TableV2FilterOperator.EQ ||
    filter.operator === TableV2FilterOperator.ANY_OF;
  return isPlainIs ? `: ${valueText}` : `: ${operatorLabel} ${valueText}`;
}

type TableV2FilterChipsProps = {
  filters: TableV2ViewFilter[];
  advancedFilter: TableV2ViewFilterGroup | null;
  onFiltersChange: (filters: TableV2ViewFilter[]) => void;
  onViewFiltersChange: (filters: TableV2ViewFilters) => void;
};

type ViewChipProps = React.ComponentProps<'button'> & { isActive: boolean };
