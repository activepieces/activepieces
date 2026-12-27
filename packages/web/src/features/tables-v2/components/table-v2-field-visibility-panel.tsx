import { TableV2FieldResponse } from '@activepieces/shared';
import { t } from 'i18next';
import { EyeIcon, EyeOffIcon, GripVerticalIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';

export function TableV2FieldVisibilityPanel({
  showTitle = true,
}: TableV2FieldVisibilityPanelProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const { hiddenFieldExternalIds, canHideField, setHiddenFieldExternalIds } =
    tablesV2UiHooks.useHiddenFieldExternalIds();
  const [search, setSearch] = useState('');
  const { mutate: moveField } = tablesV2FieldHooks.useMoveField();
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const matchingFields = fields.filter((field) =>
    field.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const shownFields = matchingFields.filter(
    (field) => !hiddenFieldExternalIds.includes(field.externalId),
  );
  const hiddenFields = matchingFields.filter((field) =>
    hiddenFieldExternalIds.includes(field.externalId),
  );

  function reorderFields({ draggedField, dropTargetField }: FieldDrop) {
    moveField({
      field: draggedField,
      position: fields.indexOf(dropTargetField),
    });
  }

  return (
    <div className="flex flex-col gap-1 p-1">
      {showTitle && (
        <span className="px-2 pt-1 text-sm font-medium">
          {t('Field visibility')}
        </span>
      )}
      <Input
        autoFocus
        value={search}
        placeholder={t('Search for a field…')}
        aria-label={t('Search for a field…')}
        className="h-8"
        onChange={(event) => setSearch(event.target.value)}
      />
      <ScrollArea viewPortClassName="max-h-96">
        <FieldGroup
          title={t('Shown in table')}
          actionLabel={t('Hide all')}
          fields={shownFields}
          isHidden={false}
          canToggle={canHideField}
          canReorder={canEditTable}
          onReorder={reorderFields}
          onAction={() =>
            setHiddenFieldExternalIds(
              fields.slice(1).map((field) => field.externalId),
            )
          }
          onToggle={(field) =>
            setHiddenFieldExternalIds([
              ...hiddenFieldExternalIds,
              field.externalId,
            ])
          }
        />
        <FieldGroup
          title={t('Hidden in table')}
          actionLabel={t('Show all')}
          fields={hiddenFields}
          isHidden
          canToggle
          canReorder={canEditTable}
          onReorder={reorderFields}
          onAction={() => setHiddenFieldExternalIds([])}
          onToggle={(field) =>
            setHiddenFieldExternalIds(
              hiddenFieldExternalIds.filter(
                (fieldId) => fieldId !== field.externalId,
              ),
            )
          }
        />
      </ScrollArea>
    </div>
  );
}

function FieldGroup({
  title,
  actionLabel,
  fields,
  isHidden,
  canToggle,
  canReorder,
  onReorder,
  onAction,
  onToggle,
}: FieldGroupProps) {
  if (fields.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-2 pt-2 pb-1">
        <span className="text-xs text-gray-11">{title}</span>
        <Button
          variant="link"
          size="xs"
          className="h-auto p-0 text-xs"
          disabled={!canToggle}
          onClick={onAction}
        >
          {actionLabel}
        </Button>
      </div>
      <Sortable
        value={fields}
        onMove={({ activeIndex, overIndex }) => {
          const draggedField = fields[activeIndex];
          const dropTargetField = fields[overIndex];
          if (draggedField && dropTargetField) {
            onReorder({ draggedField, dropTargetField });
          }
        }}
      >
        {fields.map((field) => {
          const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
          return (
            <SortableItem key={field.id} value={field.id} asChild>
              <div className="flex items-center gap-2 rounded-md py-1 pe-2 text-sm hover:bg-gray-3">
                <SortableDragHandle
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('Drag to change the field order')}
                  disabled={!canReorder}
                >
                  <GripVerticalIcon />
                </SortableDragHandle>
                <FieldIcon className="size-4 shrink-0 text-gray-11" />
                <span className="min-w-0 flex-1 truncate">{field.name}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={
                    isHidden
                      ? t('Show {name}', { name: field.name })
                      : t('Hide {name}', { name: field.name })
                  }
                  data-testid="table-v2-field-visibility-toggle"
                  disabled={!canToggle}
                  onClick={() => onToggle(field)}
                >
                  {isHidden ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </div>
            </SortableItem>
          );
        })}
      </Sortable>
    </div>
  );
}

type TableV2FieldVisibilityPanelProps = {
  showTitle?: boolean;
};

type FieldGroupProps = {
  title: string;
  actionLabel: string;
  fields: TableV2FieldResponse[];
  isHidden: boolean;
  canToggle: boolean;
  canReorder: boolean;
  onReorder: (drop: FieldDrop) => void;
  onAction: () => void;
  onToggle: (field: TableV2FieldResponse) => void;
};

type FieldDrop = {
  draggedField: TableV2FieldResponse;
  dropTargetField: TableV2FieldResponse;
};
