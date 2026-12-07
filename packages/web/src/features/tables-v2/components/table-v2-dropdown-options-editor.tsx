import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  tableV2Values,
} from '@activepieces/shared';
import { t } from 'i18next';
import { GripVerticalIcon, MoreHorizontalIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';

import { TableV2OptionBadge } from './table-v2-option-badge';
import { TableV2OptionMenu } from './table-v2-option-menu';

export function TableV2DropdownOptionsEditor({
  tableExternalId,
  field,
}: TableV2DropdownOptionsEditorProps) {
  const optionEdits = tablesV2FieldHooks.useOptionEdits({
    tableExternalId,
    fieldExternalId: field.externalId,
  });
  const [isAdding, setIsAdding] = useState(false);
  const [newOptionValue, setNewOptionValue] = useState('');
  const optionValues = field.options.map((option) => option.value);

  function addOption() {
    const trimmed = newOptionValue.trim();
    if (
      trimmed === '' ||
      !isNil(
        tableV2Values.findOptionByName({
          options: field.options,
          name: trimmed,
        }),
      )
    ) {
      return;
    }
    optionEdits.add(trimmed);
    setNewOptionValue('');
  }

  return (
    <div
      className="flex w-64 flex-col gap-0.5 p-1"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between px-2 py-1">
        <span className="text-xs text-gray-11">{t('Options')}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Add an option')}
          data-testid="table-v2-add-option-button"
          onClick={() => setIsAdding(true)}
        >
          <PlusIcon />
        </Button>
      </div>
      {isAdding && (
        <Input
          autoFocus
          value={newOptionValue}
          placeholder={t('Type a new option…')}
          aria-label={t('New option')}
          className="h-7"
          data-testid="table-v2-new-option-input"
          data-menu-stays-open-on-escape=""
          onChange={(event) => setNewOptionValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              addOption();
            }
            if (event.key === 'Escape') {
              setIsAdding(false);
            }
          }}
        />
      )}
      <Sortable
        value={field.options}
        onValueChange={(options) => optionEdits.reorder(options)}
      >
        {field.options.map((option) => (
          <SortableItem key={option.id} value={option.id} asChild>
            <div className="group/option flex items-center gap-0.5 rounded-md hover:bg-gray-3">
              <SortableDragHandle
                variant="ghost"
                size="icon-xs"
                aria-label={t('Drag to change the option order')}
              >
                <GripVerticalIcon />
              </SortableDragHandle>
              <TableV2OptionMenu
                option={option}
                fieldExternalId={field.externalId}
                optionValues={optionValues}
                onUpdate={(updated) => optionEdits.update(updated)}
              >
                <button
                  type="button"
                  aria-label={t('Edit {name}', { name: option.value })}
                  className="group/trigger flex min-w-0 flex-1 items-center gap-1 rounded-md py-1 pe-1 text-start outline-none focus-visible:bg-gray-4"
                >
                  <TableV2OptionBadge
                    value={option.value}
                    color={option.color}
                  />
                  <MoreHorizontalIcon className="ms-auto size-4 shrink-0 text-gray-11 opacity-0 group-hover/option:opacity-100 group-focus-visible/trigger:opacity-100 group-data-[state=open]/trigger:opacity-100" />
                </button>
              </TableV2OptionMenu>
            </div>
          </SortableItem>
        ))}
      </Sortable>
    </div>
  );
}

type TableV2DropdownOptionsEditorProps = {
  tableExternalId: string;
  field: Extract<TableV2FieldResponse, { type: FieldType.STATIC_DROPDOWN }>;
};
