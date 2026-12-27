import {
  TABLE_V2_SORT_LIMITS,
  TableV2SortKey,
  TableV2SortOrder,
} from '@activepieces/shared';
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

import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';

import { TableV2FieldPicker } from './table-v2-field-picker';

export function TableV2SortList({
  sort,
  onSortChange,
  onDeleteAll,
}: TableV2SortListProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const [isAddingSort, setIsAddingSort] = useState(false);
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));
  const unsortedFields = fields.filter(
    (field) =>
      !sort.some((sortKey) => sortKey.fieldExternalId === field.externalId),
  );
  const isAtLimit = sort.length >= TABLE_V2_SORT_LIMITS.maxKeys;

  function replaceSort({
    fieldId,
    sortKey,
  }: {
    fieldId: string;
    sortKey: TableV2SortKey;
  }) {
    onSortChange(
      sort
        .filter(
          (other) =>
            other.fieldExternalId === fieldId ||
            other.fieldExternalId !== sortKey.fieldExternalId,
        )
        .map((other) => (other.fieldExternalId === fieldId ? sortKey : other)),
    );
  }

  return (
    <div className="flex flex-col gap-0.5 p-1">
      <Sortable
        value={sort.map((sortKey) => ({
          ...sortKey,
          id: sortKey.fieldExternalId,
        }))}
        onValueChange={(items) =>
          onSortChange(
            items.map(({ fieldExternalId, order }) => ({
              fieldExternalId,
              order,
            })),
          )
        }
      >
        {sort.map((sortKey) => {
          const field = fieldById.get(sortKey.fieldExternalId);
          if (!field) {
            return null;
          }
          const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
          const directionLabels = tableV2FieldType.findSortDirectionLabels(
            field.type,
          );
          return (
            <SortableItem
              key={sortKey.fieldExternalId}
              value={sortKey.fieldExternalId}
              asChild
            >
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
                      const OptionIcon = tableV2FieldType.findFieldTypeIcon(
                        option.type,
                      );
                      return (
                        <DropdownMenuItem
                          key={option.externalId}
                          onSelect={() =>
                            replaceSort({
                              fieldId: sortKey.fieldExternalId,
                              sortKey: {
                                fieldExternalId: option.externalId,
                                order: sortKey.order,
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
                      {sortKey.order === TableV2SortOrder.DESC
                        ? directionLabels.desc
                        : directionLabels.asc}
                      <ChevronDownIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {[TableV2SortOrder.ASC, TableV2SortOrder.DESC].map(
                      (order) => (
                        <DropdownMenuItem
                          key={order}
                          onSelect={() =>
                            replaceSort({
                              fieldId: sortKey.fieldExternalId,
                              sortKey: {
                                fieldExternalId: sortKey.fieldExternalId,
                                order,
                              },
                            })
                          }
                        >
                          {order === TableV2SortOrder.DESC
                            ? directionLabels.desc
                            : directionLabels.asc}
                        </DropdownMenuItem>
                      ),
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="ms-auto"
                  aria-label={t('Remove sort')}
                  onClick={() =>
                    onSortChange(
                      sort.filter(
                        (other) =>
                          other.fieldExternalId !== sortKey.fieldExternalId,
                      ),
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
              onSortChange([
                ...sort,
                {
                  fieldExternalId: field.externalId,
                  order: TableV2SortOrder.ASC,
                },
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
  sort: TableV2SortKey[];
  onSortChange: (sort: TableV2SortKey[]) => void;
  onDeleteAll: () => void;
};
