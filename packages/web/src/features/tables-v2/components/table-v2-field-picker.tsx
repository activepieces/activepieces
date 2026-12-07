import { TableV2FieldResponse } from '@activepieces/shared';
import { t } from 'i18next';

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

import { tableV2FieldType } from '../lib/table-v2-field-type';

export function TableV2FieldPicker({
  fields,
  placeholder,
  onPick,
}: TableV2FieldPickerProps) {
  return (
    <Command>
      <CommandInput placeholder={placeholder} autoFocus />
      <CommandList>
        <CommandEmpty>{t('No results')}</CommandEmpty>
        {fields.map((field) => {
          const FieldIcon = tableV2FieldType.iconOf(field.type);
          return (
            <CommandItem
              key={field.externalId}
              value={field.externalId}
              keywords={[field.name]}
              onSelect={() => onPick(field)}
            >
              <FieldIcon className="text-gray-11" />
              {field.name}
            </CommandItem>
          );
        })}
      </CommandList>
    </Command>
  );
}

type TableV2FieldPickerProps = {
  fields: TableV2FieldResponse[];
  placeholder: string;
  onPick: (field: TableV2FieldResponse) => void;
};
