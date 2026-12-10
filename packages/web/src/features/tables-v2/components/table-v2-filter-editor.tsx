import {
  FieldType,
  TableV2FieldResponse,
  TableV2FilterOperator,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import {
  ChevronDownIcon,
  EllipsisIcon,
  ListFilterPlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';

import {
  FilterValueKind,
  tableV2Filters,
  TableV2ViewFilter,
} from '../lib/table-v2-filters';

export function TableV2FilterEditor({
  field,
  filter,
  onChange,
  onDelete,
  onAddToAdvancedFilter,
}: TableV2FilterEditorProps) {
  const valueKind = tableV2Filters.findOperatorValueKind(filter.operator);

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-1 text-xs text-gray-11">
        <span className="truncate">{field.name}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-0.5 rounded-sm px-1 py-0.5 font-medium hover:bg-gray-3"
            >
              {tableV2Filters
                .filterOperatorLabel({
                  operator: filter.operator,
                  fieldType: field.type,
                })
                .toLocaleLowerCase()}
              <ChevronDownIcon className="size-3" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {tableV2Filters
              .listOperatorsForFieldType(field.type)
              .map((operator) => (
                <DropdownMenuItem
                  key={operator}
                  onSelect={() =>
                    onChange(tableV2Filters.withOperator({ filter, operator }))
                  }
                >
                  {tableV2Filters.filterOperatorLabel({
                    operator,
                    fieldType: field.type,
                  })}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="ms-auto"
              aria-label={t('More')}
              data-testid="table-v2-filter-more-button"
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onDelete}>
              <Trash2Icon />
              {t('Delete filter')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onAddToAdvancedFilter}>
              <ListFilterPlusIcon />
              {t('Add to advanced filter')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {valueKind === FilterValueKind.SINGLE && (
        <SingleValueEditor
          field={field}
          operator={filter.operator}
          value={typeof filter.value === 'string' ? filter.value : ''}
          onChange={(value) => onChange({ ...filter, value })}
        />
      )}
      {valueKind === FilterValueKind.LIST &&
        field.type === FieldType.STATIC_DROPDOWN && (
          <OptionListEditor
            options={field.options.map((option) => option.value)}
            selected={Array.isArray(filter.value) ? filter.value : []}
            onChange={(value) => onChange({ ...filter, value })}
          />
        )}
    </div>
  );
}

function SingleValueEditor({
  field,
  operator,
  value,
  onChange,
}: {
  field: TableV2FieldResponse;
  operator: TableV2FilterOperator;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commitDraft = useDebouncedCallback(onChange, FILTER_TYPING_DELAY_MS, {
    flushOnExit: true,
  });

  function changeDraft(nextDraft: string) {
    setDraft(nextDraft);
    commitDraft(nextDraft);
  }

  switch (field.type) {
    case FieldType.DATE:
    case FieldType.DATETIME: {
      const selected = dayjs(value);
      const selectedDay = selected.isValid() ? selected.toDate() : undefined;
      return (
        <div className="flex flex-col gap-1">
          <ClearableInput
            value={selectedDay ? selected.format('MMMM D, YYYY') : ''}
            placeholder={t('Select a date…')}
            readOnly
            onClear={() => onChange('')}
          />
          <Calendar
            mode="single"
            selected={selectedDay}
            defaultMonth={selectedDay}
            onSelect={(day) =>
              onChange(day ? dayjs(day).format(DAY_FORMAT) : '')
            }
          />
        </div>
      );
    }
    case FieldType.NUMBER:
      return (
        <ClearableInput
          type="number"
          autoFocus
          prefix={tableV2Filters.filterOperatorLabel({
            operator,
            fieldType: field.type,
          })}
          value={draft}
          placeholder={t('Type a value…')}
          onChange={(event) => changeDraft(event.target.value)}
          onClear={() => changeDraft('')}
        />
      );
    case FieldType.TEXT:
    case FieldType.STATIC_DROPDOWN:
      return (
        <ClearableInput
          autoFocus
          value={draft}
          placeholder={t('Type a value…')}
          onChange={(event) => changeDraft(event.target.value)}
          onClear={() => changeDraft('')}
        />
      );
  }
}

function ClearableInput({
  prefix,
  onClear,
  ...inputProps
}: React.ComponentProps<typeof Input> & {
  prefix?: string;
  onClear: () => void;
}) {
  return (
    <div className="flex h-8 items-center gap-1 rounded-md border border-gray-6 bg-gray-2 px-2 focus-within:border-accent-9">
      {prefix && <span className="text-sm text-gray-11">{prefix}</span>}
      <Input
        {...inputProps}
        className="h-full border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
      />
      {inputProps.value !== '' && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="size-5"
          aria-label={t('Clear')}
          onClick={onClear}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

export function OptionListEditor({
  options,
  selected,
  onChange,
}: {
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  function toggle(option: string) {
    onChange(
      selected.includes(option)
        ? selected.filter((other) => other !== option)
        : [...selected, option],
    );
  }

  return (
    <Command className="rounded-md border border-gray-6">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1 p-1.5 pb-0">
          {selected.map((option) => (
            <Badge key={option} variant="secondary" className="gap-0.5 pe-0.5">
              {option}
              <button
                type="button"
                className="rounded-sm hover:bg-gray-5"
                aria-label={t('Remove {name}', { name: option })}
                onClick={() => toggle(option)}
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <CommandInput placeholder={t('Select one or more options…')} autoFocus />
      <CommandList>
        <CommandEmpty>{t('No options found')}</CommandEmpty>
        {options.map((option) => (
          <CommandItem
            key={option}
            value={option}
            onSelect={() => toggle(option)}
          >
            <Checkbox checked={selected.includes(option)} tabIndex={-1} />
            <Badge variant="secondary">{option}</Badge>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}

const FILTER_TYPING_DELAY_MS = 300;
const DAY_FORMAT = 'YYYY-MM-DD';

type TableV2FilterEditorProps = {
  field: TableV2FieldResponse;
  filter: TableV2ViewFilter;
  onChange: (filter: TableV2ViewFilter) => void;
  onDelete: () => void;
  onAddToAdvancedFilter: () => void;
};
