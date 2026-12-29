import { TableV2FieldResponse, TableV2SortOrder } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
} from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { tablesV2UiHooks, ViewPopover } from '../hooks/tables-v2-ui-hooks';

import { TableV2FieldPicker } from './table-v2-field-picker';
import { TableV2SortList } from './table-v2-sort-list';

export function TableV2ViewBar({ heading }: TableV2ViewBarProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const [shownPopover, openViewPopover, closeViewPopover] =
    tablesV2UiHooks.useTableViewStateContext((state) => [
      state.shownPopover,
      state.openViewPopover,
      state.closeViewPopover,
    ]);
  const { sort, setSort } = tablesV2UiHooks.useSort();
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));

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
        </div>
      </div>
      <Collapsible open={sort.length > 0}>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            {sort.length > 0 && (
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
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function ViewChip({ isActive, ...props }: ViewChipProps) {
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

type TableV2ViewBarProps = {
  heading: React.ReactNode;
};

type ViewChipProps = React.ComponentProps<'button'> & {
  isActive: boolean;
};
