import {
  FieldType,
  isNil,
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
} from '@activepieces/shared';
import { ColumnPinningState } from '@tanstack/react-table';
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

import { TableV2DropdownOptionsEditor } from './table-v2-dropdown-options-editor';

export function TableV2FieldMenu({
  tableExternalId,
  field,
  fields,
  onClose,
}: TableV2FieldMenuProps) {
  const { sorting, filters, setSorting, setFilters } = tablesV2Hooks.useView({
    tableExternalId,
    fields,
  });
  const { openFilter, setFieldToDelete, setFieldInsert } =
    tablesV2UiHooks.useUiStore();
  const { hiddenFieldIds, canHideField, setHiddenFieldIds } =
    tablesV2UiHooks.useHiddenFieldIds({ tableExternalId, fields });
  const { pinnedFieldIds, setPinnedFieldIds } =
    tablesV2UiHooks.usePinnedFieldIds({ tableExternalId });
  const { unwrappedFieldIds, setFieldWrap } =
    tablesV2UiHooks.useUnwrappedFieldIds({ tableExternalId });
  const isWrapped = !unwrappedFieldIds.includes(field.externalId);
  const isPinned = [
    ...(pinnedFieldIds.start ?? []),
    ...(pinnedFieldIds.end ?? []),
  ].includes(field.externalId);
  const updateField = tablesV2FieldHooks.useUpdateField({ tableExternalId });
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(
    !isNil(field.description) && field.description !== '',
  );
  const FieldIcon = tableV2FieldType.iconOf(field.type);
  const columnSort = sorting.find((item) => item.id === field.externalId);
  const isAtSortLimit =
    isNil(columnSort) && sorting.length >= TABLE_V2_SORT_LIMITS.maxKeys;
  const directionLabels = tableV2FieldType.sortDirectionLabels(field.type);
  const fieldIndex = fields.findIndex((other) => other.id === field.id);

  function saveName(name: string) {
    const trimmed = name.trim();
    if (trimmed !== '' && trimmed !== field.name) {
      updateField.mutate({
        field,
        request: { type: field.type, name: trimmed },
      });
    }
  }

  function saveDescription(description: string) {
    const trimmed = description.trim();
    const nextDescription = trimmed === '' ? null : trimmed;
    if (nextDescription !== (field.description ?? null)) {
      updateField.mutate({
        field,
        request: { type: field.type, description: nextDescription },
      });
    }
  }

  function sortBy(desc: boolean) {
    const columnSortToApply = { id: field.externalId, desc };
    setSorting((current) =>
      current.some((item) => item.id === field.externalId)
        ? current.map((item) =>
            item.id === field.externalId ? columnSortToApply : item,
          )
        : [...current, columnSortToApply],
    );
  }

  function filterBy() {
    if (
      !filters.some((filter) => filter.fieldExternalId === field.externalId)
    ) {
      setFilters([...filters, tableV2Filters.emptyFilterFor(field)]);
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
            <TableV2DropdownOptionsEditor
              tableExternalId={tableExternalId}
              field={field}
            />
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
            onSelect={() => sortBy(false)}
          >
            <ArrowUpIcon className="text-gray-11" />
            {directionLabels.asc}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isAtSortLimit}
            onSelect={() => sortBy(true)}
          >
            <ArrowDownIcon className="text-gray-11" />
            {directionLabels.desc}
          </DropdownMenuItem>
          {columnSort && (
            <DropdownMenuItem
              onSelect={() =>
                setSorting((current) =>
                  current.filter((item) => item.id !== field.externalId),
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
          setHiddenFieldIds([...hiddenFieldIds, field.externalId])
        }
      >
        <EyeOffIcon className="text-gray-11" />
        {t('Hide')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          setFieldWrap({ fieldExternalId: field.externalId, wrap: !isWrapped });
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
            setPinnedFieldIds(
              pinnedFieldsWithout({
                pinnedFieldIds,
                fieldId: field.externalId,
              }),
            )
          }
        >
          <PinOffIcon className="text-gray-11" />
          {t('Unpin')}
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuItem
            onSelect={() =>
              setPinnedFieldIds({
                ...pinnedFieldIds,
                start: [...(pinnedFieldIds.start ?? []), field.externalId],
              })
            }
          >
            <PinIcon className="text-gray-11" />
            {t('Pin to left')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              setPinnedFieldIds({
                ...pinnedFieldIds,
                end: [field.externalId, ...(pinnedFieldIds.end ?? [])],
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
            onSelect={() =>
              setFieldInsert({ tableExternalId, position: fieldIndex })
            }
          >
            <ArrowLeftToLineIcon className="text-gray-11" />
            {t('Insert left')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              setFieldInsert({ tableExternalId, position: fieldIndex + 1 })
            }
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
  pinnedFieldIds,
  fieldId,
}: {
  pinnedFieldIds: ColumnPinningState;
  fieldId: string;
}): ColumnPinningState {
  return {
    start: pinnedFieldIds.start?.filter((pinnedId) => pinnedId !== fieldId),
    end: pinnedFieldIds.end?.filter((pinnedId) => pinnedId !== fieldId),
  };
}

type TableV2FieldMenuProps = {
  tableExternalId: string;
  field: TableV2FieldResponse;
  fields: TableV2FieldResponse[];
  onClose: () => void;
};
