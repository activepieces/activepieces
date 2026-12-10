import { t } from 'i18next';
import { ListFilter, Search, X } from 'lucide-react';
import { useState } from 'react';
import { DateRange } from 'react-day-picker';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import { CURSOR_QUERY_PARAM } from '@/components/custom/data-table';
import { DataTableSelectPopover } from '@/components/custom/data-table/data-table-select-popover';
import { DateTimePickerWithRange } from '@/components/custom/date-time-picker-range';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { DEFAULT_DATE_PRESET } from '@/features/flow-runs/hooks/flow-run-hooks';

import { PARAM, runsFilters } from './runs-filters';
import { RunsStatusChart } from './runs-status-chart';

export function RunsToolbar({
  flowOptions,
  hideClearFilters,
}: RunsToolbarProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasActiveFilters =
    !hideClearFilters && runsFilters.hasActiveFilters(searchParams);
  const activeCount = countActive(searchParams);

  const update = (apply: (params: URLSearchParams) => void) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(CURSOR_QUERY_PARAM);
        apply(next);
        return next;
      },
      { replace: true },
    );
  };

  const clearFilters = () =>
    setSearchParams((prev) => runsFilters.cleared(prev), { replace: true });

  const controls = (
    <RunsFilterControls
      searchParams={searchParams}
      update={update}
      flowOptions={flowOptions}
    />
  );

  return (
    <div className="flex min-h-14 items-center gap-2 px-4 py-3 md:px-6">
      <div className="hidden min-w-0 flex-1 flex-wrap items-center gap-2 md:flex">
        {controls}
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            {t('Clear filters')}
          </Button>
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm">
              <ListFilter />
              {activeCount > 0
                ? t('Filters ({count})', { count: activeCount })
                : t('Filters')}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex w-72 flex-col items-stretch gap-3 p-3 [&>button]:w-full [&>button]:justify-start"
          >
            {controls}
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                {t('Clear filters')}
              </Button>
            )}
          </PopoverContent>
        </Popover>
      </div>
      <div className="ml-auto shrink-0">
        <RunsStatusChart />
      </div>
    </div>
  );
}

function RunsFilterControls({
  searchParams,
  update,
  flowOptions,
}: {
  searchParams: URLSearchParams;
  update: (apply: (params: URLSearchParams) => void) => void;
  flowOptions: { label: string; value: string }[];
}) {
  const setMany = (key: string, values: string[]) =>
    update((params) => {
      params.delete(key);
      values.forEach((value) => params.append(key, value));
    });

  return (
    <>
      <DataTableSelectPopover
        title={t('Flow')}
        className={COMPACT_CONTROL}
        options={flowOptions}
        selectedValues={new Set(searchParams.getAll(PARAM.flowId))}
        handleFilterChange={(values) => setMany(PARAM.flowId, values)}
      />
      <DataTableSelectPopover
        title={t('Status')}
        className={COMPACT_CONTROL}
        listClassName="max-h-[380px]"
        options={runsFilters.statusOptions()}
        selectedValues={
          new Set(
            searchParams
              .getAll(PARAM.status)
              .filter(runsFilters.isFlowRunStatus),
          )
        }
        handleFilterChange={(values) => setMany(PARAM.status, values)}
      />
      <DateTimePickerWithRange
        className="[&>button]:h-8 [&>button]:w-full [&>button]:border-solid [&>button]:px-2.5"
        presetType="past"
        defaultSelectedRange={DEFAULT_DATE_PRESET}
        from={searchParams.get(PARAM.createdAfter) ?? undefined}
        to={searchParams.get(PARAM.createdBefore) ?? undefined}
        onChange={(range: DateRange | undefined) =>
          update((params) => {
            params.delete(PARAM.createdAfter);
            params.delete(PARAM.createdBefore);
            if (range?.from) {
              params.set(PARAM.createdAfter, range.from.toISOString());
            }
            if (range?.to) {
              params.set(PARAM.createdBefore, range.to.toISOString());
            }
          })
        }
      />
      <ErrorSearch
        key={searchParams.get(PARAM.failedStepMessage) ?? ''}
        value={searchParams.get(PARAM.failedStepMessage) ?? ''}
        onChange={(value) =>
          update((params) => {
            params.delete(PARAM.failedStepMessage);
            if (value) {
              params.set(PARAM.failedStepMessage, value);
            }
          })
        }
      />
      <div className="flex h-8 items-center gap-2 px-1">
        <Checkbox
          id="runs-show-archived"
          checked={searchParams.get(PARAM.archivedAt) === 'true'}
          onCheckedChange={(checked) =>
            update((params) => {
              params.delete(PARAM.archivedAt);
              if (checked === true) {
                params.set(PARAM.archivedAt, 'true');
              }
            })
          }
        />
        <Label
          htmlFor="runs-show-archived"
          className="cursor-pointer text-sm font-normal whitespace-nowrap"
        >
          {t('Show archived')}
        </Label>
      </div>
    </>
  );
}

function ErrorSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedCallback(onChange, SEARCH_DEBOUNCE_MS);
  return (
    <div className="relative w-full md:w-56">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-11"
      />
      <Input
        role="searchbox"
        aria-label={t('Search errors')}
        placeholder={t('Search errors')}
        className="h-8 pr-8 pl-8"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          debounced(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            debounced.flush();
          }
        }}
      />
      {text && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Clear search')}
          className="absolute top-1/2 right-0.5 size-7 -translate-y-1/2"
          onClick={() => {
            setText('');
            debounced.cancel();
            onChange('');
          }}
        >
          <X />
        </Button>
      )}
    </div>
  );
}

function countActive(searchParams: URLSearchParams): number {
  const keys = [
    PARAM.flowId,
    PARAM.status,
    PARAM.failedStepMessage,
    PARAM.archivedAt,
  ];
  const narrowing = keys.filter((key) =>
    searchParams.getAll(key).some((v) => v !== ''),
  ).length;
  return narrowing + (runsFilters.isDefaultDateRange(searchParams) ? 0 : 1);
}

const COMPACT_CONTROL = 'h-8 border-solid px-2.5';

const SEARCH_DEBOUNCE_MS = 400;

type RunsToolbarProps = {
  flowOptions: { label: string; value: string }[];
  hideClearFilters: boolean;
};
