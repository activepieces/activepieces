import {
  FieldType,
  isNil,
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
  TableV2SortOrder,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowDownIcon,
  ArrowLeftToLineIcon,
  ArrowRightToLineIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  EyeOffIcon,
  InfoIcon,
  ListFilterIcon,
  PinIcon,
  PinOffIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  WrapTextIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import { tableV2Filters } from '../lib/table-v2-filters';
import { TableV2ViewSettings } from '../lib/table-v2-view-settings';

import { TableV2DropdownOptionsEditor } from './table-v2-dropdown-options-editor';

export function TableV2FieldMenu({ field, onClose }: TableV2FieldMenuProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const [
    viewFilters,
    pinnedFieldExternalIds,
    unwrappedFieldExternalIds,
    changeViewSettings,
    openFilter,
    setFieldToDelete,
    setFieldInsert,
  ] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.viewSettings.filters,
    state.viewSettings.pinnedFieldExternalIds,
    state.viewSettings.unwrappedFieldExternalIds,
    state.changeViewSettings,
    state.openFilter,
    state.setFieldToDelete,
    state.setFieldInsert,
  ]);
  const { sort, setSort } = tablesV2UiHooks.useSort();
  const { isFieldLimitReached } = tablesV2FieldHooks.useFieldLimit();
  const { hiddenFieldExternalIds, canHideField, setHiddenFieldExternalIds } =
    tablesV2UiHooks.useHiddenFieldExternalIds();
  const isWrapped = !unwrappedFieldExternalIds.includes(field.externalId);
  const isPinned = [
    ...pinnedFieldExternalIds.start,
    ...pinnedFieldExternalIds.end,
  ].includes(field.externalId);
  const { mutate: updateField } = tablesV2FieldHooks.useUpdateField();
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(
    !isNil(field.description) && field.description !== '',
  );
  const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
  const fieldSortKey = sort.find(
    (sortKey) => sortKey.fieldExternalId === field.externalId,
  );
  const isAtSortLimit =
    isNil(fieldSortKey) && sort.length >= TABLE_V2_SORT_LIMITS.maxKeys;
  const directionLabels = tableV2FieldType.findSortDirectionLabels(field.type);
  const fieldIndex = fields.findIndex((other) => other.id === field.id);

  function saveName(name: string) {
    const trimmed = name.trim();
    if (trimmed !== '' && trimmed !== field.name) {
      updateField({
        field,
        request: { type: field.type, name: trimmed },
      });
    }
  }

  function saveDescription(description: string) {
    const trimmed = description.trim();
    const nextDescription = trimmed === '' ? null : trimmed;
    if (nextDescription !== (field.description ?? null)) {
      updateField({
        field,
        request: { type: field.type, description: nextDescription },
      });
    }
  }

  function sortBy(order: TableV2SortOrder) {
    const sortKeyToApply = { fieldExternalId: field.externalId, order };
    setSort(
      isNil(fieldSortKey)
        ? [...sort, sortKeyToApply]
        : sort.map((sortKey) =>
            sortKey.fieldExternalId === field.externalId
              ? sortKeyToApply
              : sortKey,
          ),
    );
  }

  function filterBy() {
    if (
      !viewFilters.simple.some(
        (filter) => filter.fieldExternalId === field.externalId,
      )
    ) {
      changeViewSettings({
        filters: {
          ...viewFilters,
          simple: [
            ...viewFilters.simple,
            tableV2Filters.createEmptyFilter(field),
          ],
        },
      });
    }
    openFilter(field.externalId);
  }

  return (
    <>
      <div
        className="flex items-center gap-1 p-1"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-gray-6 bg-gray-2 px-2 focus-within:border-accent-9">
          <FieldIcon className="size-4 shrink-0 text-gray-11" />
          <Input
            autoFocus
            readOnly={!canEditTable}
            defaultValue={field.name}
            aria-label={t('Field name')}
            data-testid="table-v2-field-name-input"
            className="h-full border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
            onBlur={(event) => saveName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                saveName(event.currentTarget.value);
                onClose();
              }
            }}
          />
        </div>
        <Button
          variant={isDescriptionOpen ? 'basic' : 'ghost'}
          size="icon-sm"
          aria-label={t('Description')}
          aria-pressed={isDescriptionOpen}
          onClick={() => setIsDescriptionOpen(!isDescriptionOpen)}
        >
          <InfoIcon />
        </Button>
      </div>
      {isDescriptionOpen && (
        <div
          className="px-1 pb-1"
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Textarea
            defaultValue={field.description ?? ''}
            readOnly={!canEditTable}
            placeholder={t('Add a description…')}
            aria-label={t('Description')}
            className="text-sm"
            onBlur={(event) => saveDescription(event.target.value)}
          />
        </div>
      )}
      <DropdownMenuSeparator />
      {canEditTable && field.type === FieldType.STATIC_DROPDOWN && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <SlidersHorizontalIcon className="text-gray-11" />
            {t('Edit field')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent
            className="p-0"
            onEscapeKeyDown={(event) => {
              if (
                event.target instanceof HTMLElement &&
                event.target.closest('[data-menu-stays-open-on-escape]')
              ) {
                event.preventDefault();
              }
            }}
          >
            <TableV2DropdownOptionsEditor field={field} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuItem onSelect={filterBy}>
        <ListFilterIcon className="text-gray-11" />
        {t('Filter')}
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <ArrowUpDownIcon className="text-gray-11" />
          {t('Sort')}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuItem
            disabled={isAtSortLimit}
            onSelect={() => sortBy(TableV2SortOrder.ASC)}
          >
            <ArrowUpIcon className="text-gray-11" />
            {directionLabels.asc}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isAtSortLimit}
            onSelect={() => sortBy(TableV2SortOrder.DESC)}
          >
            <ArrowDownIcon className="text-gray-11" />
            {directionLabels.desc}
          </DropdownMenuItem>
          {fieldSortKey && (
            <DropdownMenuItem
              onSelect={() =>
                setSort(
                  sort.filter(
                    (sortKey) => sortKey.fieldExternalId !== field.externalId,
                  ),
                )
              }
            >
              <XIcon className="text-gray-11" />
              {t('Remove sort')}
            </DropdownMenuItem>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        disabled={!canHideField}
        onSelect={() =>
          setHiddenFieldExternalIds([
            ...hiddenFieldExternalIds,
            field.externalId,
          ])
        }
      >
        <EyeOffIcon className="text-gray-11" />
        {t('Hide')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          changeViewSettings({
            unwrappedFieldExternalIds: isWrapped
              ? [...unwrappedFieldExternalIds, field.externalId]
              : unwrappedFieldExternalIds.filter(
                  (fieldId) => fieldId !== field.externalId,
                ),
          });
        }}
      >
        <WrapTextIcon className="text-gray-11" />
        {t('Wrap text')}
        <Switch
          size="sm"
          checked={isWrapped}
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none ms-auto"
        />
      </DropdownMenuItem>
      {isPinned ? (
        <DropdownMenuItem
          onSelect={() =>
            changeViewSettings({
              pinnedFieldExternalIds: pinnedFieldsWithout({
                pinnedFieldExternalIds,
                fieldExternalId: field.externalId,
              }),
            })
          }
        >
          <PinOffIcon className="text-gray-11" />
          {t('Unpin')}
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuItem
            onSelect={() =>
              changeViewSettings({
                pinnedFieldExternalIds: {
                  ...pinnedFieldExternalIds,
                  start: [...pinnedFieldExternalIds.start, field.externalId],
                },
              })
            }
          >
            <PinIcon className="text-gray-11" />
            {t('Pin to left')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              changeViewSettings({
                pinnedFieldExternalIds: {
                  ...pinnedFieldExternalIds,
                  end: [field.externalId, ...pinnedFieldExternalIds.end],
                },
              })
            }
          >
            <PinIcon className="text-gray-11" />
            {t('Pin to right')}
          </DropdownMenuItem>
        </>
      )}
      {canEditTable && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={isFieldLimitReached}
            onSelect={() => setFieldInsert({ position: fieldIndex })}
          >
            <ArrowLeftToLineIcon className="text-gray-11" />
            {t('Insert left')}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isFieldLimitReached}
            onSelect={() => setFieldInsert({ position: fieldIndex + 1 })}
          >
            <ArrowRightToLineIcon className="text-gray-11" />
            {t('Insert right')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setFieldToDelete(field)}
          >
            <Trash2Icon />
            {t('Delete field')}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

function pinnedFieldsWithout({
  pinnedFieldExternalIds,
  fieldExternalId,
}: {
  pinnedFieldExternalIds: TableV2ViewSettings['pinnedFieldExternalIds'];
  fieldExternalId: string;
}): TableV2ViewSettings['pinnedFieldExternalIds'] {
  return {
    start: pinnedFieldExternalIds.start.filter(
      (pinnedId) => pinnedId !== fieldExternalId,
    ),
    end: pinnedFieldExternalIds.end.filter(
      (pinnedId) => pinnedId !== fieldExternalId,
    ),
  };
}

type TableV2FieldMenuProps = {
  field: TableV2FieldResponse;
  onClose: () => void;
};
