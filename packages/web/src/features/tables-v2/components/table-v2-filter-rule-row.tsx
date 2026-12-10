import { FieldType, TableV2FieldResponse } from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import {
  FilterValueKind,
  tableV2Filters,
  TableV2ViewFilter,
} from '../lib/table-v2-filters';

import { TableV2FieldPicker } from './table-v2-field-picker';
import { OptionListEditor } from './table-v2-filter-editor';

export function TableV2FilterRuleRow({
  rule,
  onChange,
}: {
  rule: TableV2ViewFilter;
  onChange: (rule: TableV2ViewFilter) => void;
}) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const [isFieldPickerOpen, setIsFieldPickerOpen] = useState(false);
  const field = fields.find(
    (candidate) => candidate.externalId === rule.fieldExternalId,
  );
  if (!field) {
    return null;
  }
  const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <Popover open={isFieldPickerOpen} onOpenChange={setIsFieldPickerOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-36 shrink-0 justify-between font-normal"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <FieldIcon className="text-gray-11" />
              <span className="truncate">{field.name}</span>
            </span>
            <ChevronDownIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <TableV2FieldPicker
            fields={fields}
            placeholder={t('Filter by…')}
            onPick={(pickedField) => {
              setIsFieldPickerOpen(false);
              onChange(tableV2Filters.createEmptyFilter(pickedField));
            }}
          />
        </PopoverContent>
      </Popover>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-36 shrink-0 justify-between font-normal"
          >
            <span className="truncate">
              {tableV2Filters.filterOperatorLabel({
                operator: rule.operator,
                fieldType: field.type,
              })}
            </span>
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {tableV2Filters
            .listOperatorsForFieldType(field.type)
            .map((operator) => (
              <DropdownMenuItem
                key={operator}
                onSelect={() =>
                  onChange(
                    tableV2Filters.withOperator({ filter: rule, operator }),
                  )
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
      <div className="w-44 shrink-0">
        <RuleValueInput field={field} rule={rule} onChange={onChange} />
      </div>
    </div>
  );
}

function RuleValueInput({
  field,
  rule,
  onChange,
}: {
  field: TableV2FieldResponse;
  rule: TableV2ViewFilter;
  onChange: (rule: TableV2ViewFilter) => void;
}) {
  const valueKind = tableV2Filters.findOperatorValueKind(rule.operator);
  if (valueKind === FilterValueKind.NONE) {
    return null;
  }
  if (valueKind === FilterValueKind.LIST) {
    const selected = Array.isArray(rule.value) ? rule.value : [];
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-between font-normal"
          >
            <span className="truncate">
              {selected.length > 0
                ? selected.join(', ')
                : t('Select an option')}
            </span>
            <ChevronDownIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <OptionListEditor
            options={
              field.type === FieldType.STATIC_DROPDOWN
                ? field.options.map((option) => option.value)
                : []
            }
            selected={selected}
            onChange={(value) => onChange({ ...rule, value })}
          />
        </PopoverContent>
      </Popover>
    );
  }
  const value = typeof rule.value === 'string' ? rule.value : '';
  if (field.type === FieldType.DATE || field.type === FieldType.DATETIME) {
    const day = dayjs(value);
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-between font-normal"
          >
            <span className="truncate">
              {day.isValid() ? day.format('MMMM D, YYYY') : t('Select a date…')}
            </span>
            <ChevronDownIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            selected={day.isValid() ? day.toDate() : undefined}
            defaultMonth={day.isValid() ? day.toDate() : undefined}
            onSelect={(picked) =>
              onChange({
                ...rule,
                value: picked ? dayjs(picked).format(DAY_FORMAT) : '',
              })
            }
          />
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <DraftInput
      type={field.type === FieldType.NUMBER ? 'number' : 'text'}
      value={value}
      onChange={(nextValue) => onChange({ ...rule, value: nextValue })}
    />
  );
}

function DraftInput({
  type,
  value,
  onChange,
}: {
  type: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commitDraft = useDebouncedCallback(
    (nextValue: string) => {
      onChange(nextValue);
      setDraft(null);
    },
    FILTER_TYPING_DELAY_MS,
    { flushOnExit: true },
  );
  return (
    <Input
      type={type}
      className="h-8"
      value={draft ?? value}
      placeholder={t('Type a value…')}
      onChange={(event) => {
        setDraft(event.target.value);
        commitDraft(event.target.value);
      }}
    />
  );
}

const FILTER_TYPING_DELAY_MS = 300;
const DAY_FORMAT = 'YYYY-MM-DD';
