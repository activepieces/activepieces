import {
  isNil,
  TableV2FieldOptionResponse,
  tableV2Values,
} from '@activepieces/shared';
import { t } from 'i18next';
import { CheckIcon, Trash2Icon } from 'lucide-react';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2OptionColor } from '../lib/table-v2-option-color';

export function TableV2OptionMenu({
  fieldExternalId,
  option,
  optionValues,
  onUpdate,
  children,
}: TableV2OptionMenuProps) {
  const [setOptionToDelete] = tablesV2UiHooks.useTableViewStateContext(
    (state) => [state.setOptionToDelete],
  );
  const selectedColor = tableV2OptionColor.toChoice(option.color);

  function rename(value: string) {
    const trimmed = value.trim();
    const isUnchanged = trimmed === option.value;
    const isNameTakenByOtherOption = optionValues.some(
      (other) =>
        other !== option.value &&
        tableV2Values.optionNameKey(other) ===
          tableV2Values.optionNameKey(trimmed),
    );
    if (trimmed === '' || isUnchanged || isNameTakenByOtherOption) {
      return;
    }
    onUpdate({ ...option, value: trimmed });
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
        className="w-56"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="p-1" onKeyDown={(event) => event.stopPropagation()}>
          <Input
            autoFocus
            defaultValue={option.value}
            aria-label={t('Option name')}
            data-testid="table-v2-option-name-input"
            className="h-8"
            onBlur={(event) => rename(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              }
            }}
          />
        </div>
        <DropdownMenuItem
          onSelect={() => setOptionToDelete({ fieldExternalId, option })}
        >
          <Trash2Icon className="text-gray-11" />
          {t('Delete')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-gray-11">
          {t('Colors')}
        </DropdownMenuLabel>
        <ScrollArea viewPortClassName="max-h-64">
          {tableV2OptionColor.choices.map((colorName) => (
            <DropdownMenuItem
              key={colorName ?? 'default'}
              className="gap-2.5"
              onSelect={() => onUpdate({ ...option, color: colorName })}
            >
              <span
                aria-hidden="true"
                className="flex size-5.5 shrink-0 items-center justify-center rounded-[5px] bg-gray-3 text-xs font-semibold text-gray-12"
                style={tableV2OptionColor.buildColorStyle(colorName)}
              >
                Aa
              </span>
              {tableV2OptionColor.findColorLabel(colorName)}
              {selectedColor === colorName && (
                <CheckIcon className="ms-auto text-gray-11" />
              )}
            </DropdownMenuItem>
          ))}
        </ScrollArea>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TableV2DeleteOptionDialog() {
  const [optionToDelete, setOptionToDelete] =
    tablesV2UiHooks.useTableViewStateContext((state) => [
      state.optionToDelete,
      state.setOptionToDelete,
    ]);
  const optionEdits = tablesV2FieldHooks.useOptionEdits({
    fieldExternalId: optionToDelete?.fieldExternalId ?? '',
  });

  return (
    <ConfirmationDeleteDialog
      open={!isNil(optionToDelete)}
      onOpenChange={(open) => {
        if (!open) {
          setOptionToDelete(null);
        }
      }}
      title={t('Delete "{option}" Option?', {
        option: optionToDelete?.option.value ?? '',
      })}
      message={t(
        'Cells that use it become empty, and filters that use it are removed.',
      )}
      entityName={optionToDelete?.option.value ?? ''}
      buttonText={t('Delete')}
      mutationFn={async () => {
        if (!isNil(optionToDelete)) {
          optionEdits.remove(optionToDelete.option.id);
        }
      }}
    />
  );
}

type TableV2OptionMenuProps = {
  fieldExternalId: string;
  option: TableV2FieldOptionResponse;
  optionValues: string[];
  onUpdate: (option: TableV2FieldOptionResponse) => void;
  children: React.ReactNode;
};
