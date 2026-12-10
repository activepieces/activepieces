import { FieldType, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { MoreHorizontalIcon, PlusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import {
  FieldInsert,
  NewFieldPopoverPlace,
  tablesV2UiHooks,
} from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';

import { TableV2FieldVisibilityPanel } from './table-v2-field-visibility-panel';

export function TableV2AddFieldButton({
  position,
}: TableV2AddFieldButtonProps) {
  const { maxFields, isFieldLimitReached } = tablesV2FieldHooks.useFieldLimit();
  const addFieldButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t('Add field')}
      className="text-gray-11"
      disabled={isFieldLimitReached}
      data-testid="table-v2-add-field-button"
    >
      <PlusIcon />
    </Button>
  );
  return (
    <div className="flex items-center gap-0.5">
      {isFieldLimitReached ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>{addFieldButton}</span>
          </TooltipTrigger>
          <TooltipContent>
            {t('This table has the most fields allowed ({max}).', {
              max: maxFields,
            })}
          </TooltipContent>
        </Tooltip>
      ) : (
        <TableV2NewFieldPopover
          position={position}
          place={NewFieldPopoverPlace.HEADER}
        >
          {addFieldButton}
        </TableV2NewFieldPopover>
      )}
      <Sheet>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('Field visibility')}
            className="text-gray-11"
            data-testid="table-v2-field-options-button"
          >
            <MoreHorizontalIcon />
          </Button>
        </SheetTrigger>
        <SheetContent
          overlayClassName="bg-transparent"
          className="w-80 gap-0 p-0 sm:max-w-80"
          data-testid="table-v2-field-options-sheet"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <SheetHeader>
            <SheetTitle>{t('Field visibility')}</SheetTitle>
          </SheetHeader>
          <div className="px-2">
            <TableV2FieldVisibilityPanel showTitle={false} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function TableV2NewFieldPopover({
  position,
  place,
  children,
}: TableV2NewFieldPopoverProps) {
  const [isOpen, setOpenNewFieldPopover] =
    tablesV2UiHooks.useTableViewStateContext((state) => [
      state.openNewFieldPopover?.place === place,
      state.setOpenNewFieldPopover,
    ]);
  const setIsOpen = (open: boolean) =>
    setOpenNewFieldPopover(open ? { place } : null);
  const [name, setName] = useState('');
  const { mutate: createField } = tablesV2FieldHooks.useCreateField();

  function create(type: FieldType) {
    const trimmed = name.trim();
    createField({
      request: tableV2FieldType.buildCreateFieldRequest({
        type,
        name:
          trimmed === '' ? tableV2FieldType.findFieldTypeLabel(type) : trimmed,
      }),
      position,
    });
    setIsOpen(false);
  }

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) {
          setName('');
        }
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className="w-72 p-1"
        data-testid="table-v2-new-field-popover"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="p-1">
          <Input
            autoFocus
            value={name}
            placeholder={t('Type field name…')}
            aria-label={t('Field name')}
            data-testid="table-v2-new-field-name-input"
            className="h-8"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
        <TableV2FieldTypeGrid onPick={create} />
      </PopoverContent>
    </Popover>
  );
}

export function TableV2InsertFieldHeader() {
  const [fieldInsert] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.fieldInsert,
  ]);
  return isNil(fieldInsert) ? null : (
    <InsertFieldHeaderInput fieldInsert={fieldInsert} />
  );
}

function InsertFieldHeaderInput({ fieldInsert }: InsertFieldHeaderInputProps) {
  const [setFieldInsert] = tablesV2UiHooks.useTableViewStateContext((state) => [
    state.setFieldInsert,
  ]);
  const { mutate: createField } = tablesV2FieldHooks.useCreateField();
  const [name, setName] = useState('');
  const [pickedType, setPickedType] = useState<FieldType | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const PickedTypeIcon = isNil(pickedType)
    ? null
    : tableV2FieldType.findFieldTypeIcon(pickedType);

  useEffect(() => {
    const focusTimer = window.setTimeout(() => inputRef.current?.focus());
    return () => window.clearTimeout(focusTimer);
  }, []);

  function cancel() {
    setFieldInsert(null);
  }

  function create(type: FieldType) {
    const trimmed = name.trim();
    const fieldName =
      trimmed === '' ? tableV2FieldType.findFieldTypeLabel(type) : trimmed;
    setPickedType(type);
    setName(fieldName);
    createField(
      {
        request: tableV2FieldType.buildCreateFieldRequest({
          type,
          name: fieldName,
        }),
        position: fieldInsert.position,
      },
      {
        onSuccess: cancel,
        onError: cancel,
      },
    );
  }

  return (
    <Popover
      open={isNil(pickedType)}
      onOpenChange={(open) => {
        if (!open && isNil(pickedType)) {
          cancel();
        }
      }}
    >
      <PopoverAnchor asChild>
        <div ref={anchorRef} className="flex size-full items-center gap-1.5">
          {PickedTypeIcon && (
            <PickedTypeIcon className="size-3.5 shrink-0 text-gray-11" />
          )}
          <input
            ref={inputRef}
            value={name}
            readOnly={!isNil(pickedType)}
            placeholder={t('Type field name…')}
            aria-label={t('Field name')}
            data-testid="table-v2-new-field-name-input"
            className="w-full bg-transparent text-sm outline-none placeholder:text-gray-11"
            onChange={(event) => setName(event.target.value)}
            onBlur={(event) => {
              if (
                event.relatedTarget instanceof Element &&
                event.relatedTarget.closest(CLOSING_MENU_SELECTOR)
              ) {
                requestAnimationFrame(() => inputRef.current?.focus());
              }
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape' && isNil(pickedType)) {
                cancel();
              }
            }}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-72 p-1"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onFocusOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            anchorRef.current?.contains(event.target)
          ) {
            event.preventDefault();
          }
        }}
      >
        <TableV2FieldTypeGrid onPick={create} />
      </PopoverContent>
    </Popover>
  );
}

function TableV2FieldTypeGrid({
  onPick,
}: {
  onPick: (type: FieldType) => void;
}) {
  return (
    <div className="flex flex-col">
      <span className="px-2 pt-1 pb-1 text-xs text-gray-11">
        {t('Select type')}
      </span>
      <div className="grid grid-cols-2 gap-0.5">
        {tableV2FieldType.types.map((type) => {
          const TypeIcon = tableV2FieldType.findFieldTypeIcon(type);
          return (
            <button
              key={type}
              type="button"
              data-testid={`table-v2-new-field-type-${type}`}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-gray-4 focus-visible:bg-gray-4 focus-visible:outline-none [&_svg]:size-4 [&_svg]:text-gray-11"
              onClick={() => onPick(type)}
            >
              <TypeIcon />
              {tableV2FieldType.findFieldTypeLabel(type)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const CLOSING_MENU_SELECTOR =
  '[data-slot="dropdown-menu-content"][data-state="closed"]';

type TableV2AddFieldButtonProps = {
  position: number;
};

type TableV2NewFieldPopoverProps = TableV2AddFieldButtonProps & {
  place: NewFieldPopoverPlace;
  children: React.ReactNode;
};

type InsertFieldHeaderInputProps = {
  fieldInsert: FieldInsert;
};
