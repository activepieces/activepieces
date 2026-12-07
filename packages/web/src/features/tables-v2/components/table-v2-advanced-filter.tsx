import {
  TableV2FieldResponse,
  TableV2FilterGroupOperator,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ChevronDownIcon,
  CopyIcon,
  EllipsisIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import {
  tableV2Filters,
  TableV2ViewFilterGroup,
  TableV2ViewFilterItem,
} from '../lib/table-v2-filters';

import { TableV2FilterRuleRow } from './table-v2-filter-rule-row';

export function TableV2AdvancedFilterEditor({
  advancedFilter,
  fields,
  onChange,
  onDelete,
}: TableV2AdvancedFilterEditorProps) {
  return (
    <div
      className="flex flex-col gap-1.5 p-2"
      data-testid="table-v2-advanced-filter"
    >
      <FilterGroupRows
        group={advancedFilter}
        fields={fields}
        layer={1}
        onChange={(group) => onChange(group.items.length > 0 ? group : null)}
      />
      <div className="flex items-center gap-1">
        <AddItemMenu
          fields={fields}
          canAddGroup={tableV2Filters.advancedFilterMaxLayers > 1}
          onAdd={(item) =>
            onChange({
              ...advancedFilter,
              items: [...advancedFilter.items, item],
            })
          }
        />
        <Button
          variant="ghost"
          size="xs"
          className="text-gray-11"
          onClick={onDelete}
        >
          <Trash2Icon />
          {t('Delete filter')}
        </Button>
      </div>
    </div>
  );
}

function FilterGroupRows({
  group,
  fields,
  layer,
  onChange,
}: {
  group: TableV2ViewFilterGroup;
  fields: TableV2FieldResponse[];
  layer: number;
  onChange: (group: TableV2ViewFilterGroup) => void;
}) {
  function changeItems(items: TableV2ViewFilterItem[]) {
    onChange({ ...group, items });
  }

  function replaceItem({
    index,
    item,
  }: {
    index: number;
    item: TableV2ViewFilterItem;
  }) {
    changeItems(
      group.items.map((other, otherIndex) =>
        otherIndex === index ? item : other,
      ),
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {group.items.map((item, index) => (
        <div key={index} className="flex items-start gap-1.5">
          <JoinCell
            index={index}
            operator={group.operator}
            onChange={(operator) => onChange({ ...group, operator })}
          />
          {tableV2Filters.isGroup(item) ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-md border border-gray-5 bg-gray-2 p-2">
              <FilterGroupRows
                group={item}
                fields={fields}
                layer={layer + 1}
                onChange={(nextGroup) =>
                  replaceItem({ index, item: nextGroup })
                }
              />
              <AddItemMenu
                fields={fields}
                canAddGroup={layer + 1 < tableV2Filters.advancedFilterMaxLayers}
                onAdd={(newItem) =>
                  replaceItem({
                    index,
                    item: { ...item, items: [...item.items, newItem] },
                  })
                }
              />
            </div>
          ) : (
            <TableV2FilterRuleRow
              rule={item}
              fields={fields}
              onChange={(rule) => replaceItem({ index, item: rule })}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('More')}>
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  changeItems(
                    group.items.filter((_, otherIndex) => otherIndex !== index),
                  );
                }}
              >
                <Trash2Icon />
                {t('Remove')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  changeItems([
                    ...group.items.slice(0, index + 1),
                    item,
                    ...group.items.slice(index + 1),
                  ]);
                }}
              >
                <CopyIcon />
                {t('Duplicate')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ))}
    </div>
  );
}

function JoinCell({
  index,
  operator,
  onChange,
}: {
  index: number;
  operator: TableV2FilterGroupOperator;
  onChange: (operator: TableV2FilterGroupOperator) => void;
}) {
  if (index !== 1) {
    return (
      <span className="flex h-8 w-16 shrink-0 items-center px-2 text-sm text-gray-11">
        {index === 0 ? t('Where') : groupOperatorLabel(operator)}
      </span>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-16 shrink-0 justify-between font-normal"
          data-testid="table-v2-filter-join-button"
        >
          {groupOperatorLabel(operator)}
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {Object.values(TableV2FilterGroupOperator).map((groupOperator) => (
          <DropdownMenuItem
            key={groupOperator}
            onSelect={() => onChange(groupOperator)}
          >
            {groupOperatorLabel(groupOperator)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AddItemMenu({
  fields,
  canAddGroup,
  onAdd,
}: {
  fields: TableV2FieldResponse[];
  canAddGroup: boolean;
  onAdd: (item: TableV2ViewFilterItem) => void;
}) {
  const [firstField] = fields;
  if (!firstField) {
    return null;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          className="self-start text-gray-11"
          data-testid="table-v2-add-filter-rule-button"
        >
          <PlusIcon />
          {t('Add filter rule')}
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem
          onSelect={() => onAdd(tableV2Filters.emptyFilterFor(firstField))}
        >
          <PlusIcon />
          {t('Add filter rule')}
        </DropdownMenuItem>
        {canAddGroup && (
          <DropdownMenuItem
            onSelect={() => onAdd(tableV2Filters.emptyGroupFor(firstField))}
          >
            <CopyIcon />
            <div className="flex flex-col">
              <span>{t('Add filter group')}</span>
              <span className="text-xs text-gray-11">
                {t('A group to nest more filters')}
              </span>
            </div>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function groupOperatorLabel(operator: TableV2FilterGroupOperator): string {
  switch (operator) {
    case TableV2FilterGroupOperator.AND:
      return t('And');
    case TableV2FilterGroupOperator.OR:
      return t('Or');
  }
}

type TableV2AdvancedFilterEditorProps = {
  advancedFilter: TableV2ViewFilterGroup;
  fields: TableV2FieldResponse[];
  onChange: (advancedFilter: TableV2ViewFilterGroup | null) => void;
  onDelete: () => void;
};
