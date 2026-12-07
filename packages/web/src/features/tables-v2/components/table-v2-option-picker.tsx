import { FieldType, isNil, tableV2Values } from '@activepieces/shared';
import { t } from 'i18next';
import { GripVerticalIcon, MoreHorizontalIcon, XIcon } from 'lucide-react';
import { createContext, useContext, useState } from 'react';

import { CellEditorProps } from '@/components/custom/data-grid/lib/data-grid-types';
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';
import { cn } from '@/lib/utils';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tableV2OptionColor } from '../lib/table-v2-option-color';

import { TableV2OptionBadge } from './table-v2-option-badge';
import { TableV2OptionMenu } from './table-v2-option-menu';

export function TableV2OptionPicker({
  columnId,
  value,
  pendingChar,
  onCommit,
}: CellEditorProps) {
  const tableExternalId = useContext(TableV2GridTableContext) ?? '';
  const { data: fields } = tablesV2Hooks.useFields({
    tableExternalId,
    refetchOnMount: false,
  });
  const optionEdits = tablesV2FieldHooks.useOptionEdits({
    tableExternalId,
    fieldExternalId: columnId,
  });
  const [search, setSearch] = useState(pendingChar ?? '');
  const field = fields?.find((candidate) => candidate.externalId === columnId);
  if (isNil(field) || field.type !== FieldType.STATIC_DROPDOWN) {
    return null;
  }
  const selectedValue = typeof value === 'string' ? value : null;
  const selectedOption = field.options.find(
    (option) => option.value === selectedValue,
  );
  const optionValues = field.options.map((option) => option.value);
  const trimmedSearch = search.trim();
  const visibleOptions = field.options.filter((option) =>
    option.value
      .toLocaleLowerCase()
      .includes(trimmedSearch.toLocaleLowerCase()),
  );
  const canCreate =
    trimmedSearch !== '' &&
    isNil(
      tableV2Values.findOptionByName({
        options: field.options,
        name: trimmedSearch,
      }),
    );

  function createAndChoose() {
    if (optionEdits.add(trimmedSearch)) {
      onCommit(trimmedSearch);
    }
  }

  return (
    <Command shouldFilter={false} className="w-72 bg-transparent" loop>
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-6 px-2 py-1.5">
        {selectedOption && (
          <span className="flex items-center gap-0.5">
            <TableV2OptionBadge
              value={selectedOption.value}
              color={selectedOption.color}
            />
            <button
              type="button"
              aria-label={t('Remove {name}', { name: selectedOption.value })}
              className="rounded-sm text-gray-11 hover:bg-gray-4"
              onClick={() => onCommit(null)}
            >
              <XIcon className="size-3" />
            </button>
          </span>
        )}
        <CommandInput
          autoFocus
          value={search}
          onValueChange={setSearch}
          placeholder={selectedOption ? '' : t('Search for an option…')}
          data-testid="table-v2-option-search"
          containerClassName={cn(
            'flex-1 border-0 px-0',
            selectedOption && '[&>svg]:hidden',
          )}
          className="h-7"
        />
      </div>
      <CommandList>
        <div className="px-3 pt-2 pb-1 text-xs text-gray-11">
          {t('Select an option or create one')}
        </div>
        <Sortable
          value={field.options}
          onValueChange={(options) => optionEdits.reorder(options)}
        >
          <div className="p-1">
            {visibleOptions.map((option) => (
              <SortableItem key={option.id} value={option.id} asChild>
                <CommandItem
                  value={option.id}
                  className="group/option gap-1 py-1"
                  onSelect={() => onCommit(option.value)}
                >
                  <SortableDragHandle
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t('Drag to change the option order')}
                    className="text-gray-11"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <GripVerticalIcon />
                  </SortableDragHandle>
                  <TableV2OptionBadge
                    value={option.value}
                    color={option.color}
                  />
                  <TableV2OptionMenu
                    option={option}
                    fieldExternalId={field.externalId}
                    optionValues={optionValues}
                    onUpdate={(updated) => optionEdits.update(updated)}
                  >
                    <button
                      type="button"
                      aria-label={t('Edit {name}', { name: option.value })}
                      className="ms-auto rounded-sm p-0.5 text-gray-11 opacity-0 group-hover/option:opacity-100 hover:bg-gray-5 focus-visible:opacity-100 data-[state=open]:bg-gray-5 data-[state=open]:opacity-100"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <MoreHorizontalIcon className="size-4" />
                    </button>
                  </TableV2OptionMenu>
                </CommandItem>
              </SortableItem>
            ))}
            {canCreate && (
              <CommandItem
                value={CREATE_OPTION_ROW_VALUE}
                className="gap-1.5 py-1"
                data-testid="table-v2-create-option"
                onSelect={createAndChoose}
              >
                <span className="text-sm text-gray-11">{t('Create')}</span>
                <TableV2OptionBadge
                  value={trimmedSearch}
                  color={tableV2OptionColor.nextFor(field.options)}
                />
              </CommandItem>
            )}
          </div>
        </Sortable>
      </CommandList>
    </Command>
  );
}

const CREATE_OPTION_ROW_VALUE = '$create';

export const TableV2GridTableContext = createContext<string | null>(null);
