import { TableV2FieldResponse } from '@activepieces/shared';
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

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';

import { TableV2FieldPicker } from './table-v2-field-picker';
import { TableV2SortList } from './table-v2-sort-list';

export function TableV2ViewBar({ fields, heading }: TableV2ViewBarProps) {
  const { sorting, setSorting } = tablesV2Hooks.useView({ fields });
  const [openPopover, setOpenPopover] = React.useState<ViewPopover | null>(
    null,
  );
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));

  function addFirstSort(field: TableV2FieldResponse) {
    setSorting([{ id: field.externalId, desc: false }]);
    setOpenPopover(ViewPopover.SORT_LIST);
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2">
        {heading}
        <div className="ms-auto flex items-center gap-0.5">
          <Popover
            open={openPopover === ViewPopover.SORT_PICKER}
            onOpenChange={(open) =>
              setOpenPopover(
                open
                  ? sorting.length > 0
                    ? ViewPopover.SORT_LIST
                    : ViewPopover.SORT_PICKER
                  : null,
              )
            }
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button
                    variant={sorting.length > 0 ? 'basic' : 'ghost'}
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
      <Collapsible open={sorting.length > 0}>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            {sorting.length > 0 && (
              <Popover
                open={openPopover === ViewPopover.SORT_LIST}
                onOpenChange={(open) =>
                  setOpenPopover(open ? ViewPopover.SORT_LIST : null)
                }
              >
                <PopoverTrigger asChild>
                  <ViewChip isActive data-testid="table-v2-sort-chip">
                    {sorting.length === 1 ? (
                      <>
                        {sorting[0].desc ? <ArrowDownIcon /> : <ArrowUpIcon />}
                        <span className="truncate">
                          {fieldById.get(sorting[0].id)?.name}
                        </span>
                      </>
                    ) : (
                      <>
                        <ArrowUpDownIcon />
                        {t('{count} sorts', { count: sorting.length })}
                      </>
                    )}
                    <ChevronDownIcon />
                  </ViewChip>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto p-0">
                  <TableV2SortList
                    sorting={sorting}
                    fields={fields}
                    onSortingChange={setSorting}
                    onDeleteAll={() => {
                      setOpenPopover(null);
                      setSorting([]);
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

enum ViewPopover {
  SORT_PICKER = 'SORT_PICKER',
  SORT_LIST = 'SORT_LIST',
}

type TableV2ViewBarProps = {
  fields: TableV2FieldResponse[];
  heading: React.ReactNode;
};

type ViewChipProps = React.ComponentProps<'button'> & {
  isActive: boolean;
};
