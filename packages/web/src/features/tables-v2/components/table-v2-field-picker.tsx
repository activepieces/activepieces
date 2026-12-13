import { TableV2FieldResponse } from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { ScrollArea } from '@/components/ui/scroll-area';

import { tableV2FieldType } from '../lib/table-v2-field-type';

export function TableV2FieldPicker({
  fields,
  placeholder,
  onPick,
}: TableV2FieldPickerProps) {
  const [search, setSearch] = useState('');
  const searchKey = search.trim().toLocaleLowerCase();
  const matchingFields = fields.filter((field) =>
    field.name.toLocaleLowerCase().includes(searchKey),
  );
  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder={placeholder}
        value={search}
        onValueChange={setSearch}
        autoFocus
      />
      <CommandList className="max-h-none">
        <ScrollArea viewPortClassName="max-h-64">
          <CommandEmpty>{t('No results')}</CommandEmpty>
          {matchingFields.map((field) => {
            const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
            return (
              <CommandItem
                key={field.externalId}
                value={field.externalId}
                onSelect={() => onPick(field)}
              >
                <FieldIcon className="text-gray-11" />
                {field.name}
              </CommandItem>
            );
          })}
        </ScrollArea>
      </CommandList>
    </Command>
  );
}

type TableV2FieldPickerProps = {
  fields: TableV2FieldResponse[];
  placeholder: string;
  onPick: (field: TableV2FieldResponse) => void;
};
