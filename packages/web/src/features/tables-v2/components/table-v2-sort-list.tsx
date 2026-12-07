import {
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
} from '@activepieces/shared';
import { ColumnSort, SortingState } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ChevronDownIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';

import { tableV2FieldType } from '../lib/table-v2-field-type';

import { TableV2FieldPicker } from './table-v2-field-picker';

export function TableV2SortList({
  sorting,
  fields,
  onSortingChange,
  onDeleteAll,
}: TableV2SortListProps) {
  const [isAddingSort, setIsAddingSort] = useState(false);
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));
  const unsortedFields = fields.filter(
    (field) =>
      !sorting.some((columnSort) => columnSort.id === field.externalId),
  );
  const isAtLimit = sorting.length >= TABLE_V2_SORT_LIMITS.maxKeys;

  function replaceSort({
    fieldId,
    columnSort,
  }: {
    fieldId: string;
    columnSort: ColumnSort;
  }) {
    onSortingChange(
      sorting
        .filter((other) => other.id === fieldId || other.id !== columnSort.id)
        .map((other) => (other.id === fieldId ? columnSort : other)),
    );
  }

  return (
    <div className="flex flex-col gap-0.5 p-1">
      <Sortable
        value={sorting}
        onValueChange={(items) =>
          onSortingChange(items.map(({ id, desc }) => ({ id, desc })))
        }
      >
        {sorting.map((columnSort) => {
          const field = fieldById.get(columnSort.id);
          if (!field) {
            return null;
          }
          const FieldIcon = tableV2FieldType.iconOf(field.type);
          const directionLabels = tableV2FieldType.sortDirectionLabels(
            field.type,
          );
          return (
            <SortableItem key={columnSort.id} value={columnSort.id} asChild>
              <div className="flex items-center gap-1.5 px-1 py-0.5">
                <SortableDragHandle
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('Drag to change the sort order')}
                >
                  <GripVerticalIcon />
                </SortableDragHandle>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="xs" className="max-w-40">
                      <FieldIcon />
                      <span className="truncate">{field.name}</span>
                      <ChevronDownIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {fields.map((option) => {
                      const OptionIcon = tableV2FieldType.iconOf(option.type);
                      return (
                        <DropdownMenuItem
                          key={option.externalId}
                          onSelect={() =>
                            replaceSort({
                              fieldId: columnSort.id,
                              columnSort: {
                                id: option.externalId,
                                desc: columnSort.desc,
                              },
                            })
                          }
                        >
                          <OptionIcon />
                          {option.name}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="xs">
                      {columnSort.desc
                        ? directionLabels.desc
                        : directionLabels.asc}
                      <ChevronDownIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {[false, true].map((desc) => (
                      <DropdownMenuItem
                        key={String(desc)}
                        onSelect={() =>
                          replaceSort({
                            fieldId: columnSort.id,
                            columnSort: { id: columnSort.id, desc },
                          })
                        }
                      >
                        {desc ? directionLabels.desc : directionLabels.asc}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="ms-auto"
                  aria-label={t('Remove sort')}
                  onClick={() =>
                    onSortingChange(
                      sorting.filter((other) => other.id !== columnSort.id),
                    )
                  }
                >
                  <XIcon />
                </Button>
              </div>
            </SortableItem>
          );
        })}
      </Sortable>
      <Popover open={isAddingSort} onOpenChange={setIsAddingSort}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="justify-start text-gray-11"
            disabled={isAtLimit || unsortedFields.length === 0}
          >
            <PlusIcon />
            {isAtLimit
              ? t('{max} sorts is the limit', {
                  max: TABLE_V2_SORT_LIMITS.maxKeys,
                })
              : t('Add sort')}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <TableV2FieldPicker
            fields={unsortedFields}
            placeholder={t('Search for a field…')}
            onPick={(field) => {
              onSortingChange([
                ...sorting,
                { id: field.externalId, desc: false },
              ]);
              setIsAddingSort(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <Button
        variant="ghost"
        size="sm"
        className="justify-start text-gray-11"
        onClick={onDeleteAll}
      >
        <Trash2Icon />
        {t('Delete sort')}
      </Button>
    </div>
  );
}

type TableV2SortListProps = {
  sorting: SortingState;
  fields: TableV2FieldResponse[];
  onSortingChange: (sorting: SortingState) => void;
  onDeleteAll: () => void;
};
