'use client';

import type { RowData } from '@tanstack/react-table';
import { t } from 'i18next';
import * as React from 'react';

import {
  DataGridCell,
  useCellValue,
} from '@/components/custom/data-grid/data-grid-cell';
import { useDebouncedCallback } from '@/components/custom/data-grid/hooks/use-debounced-callback';
import type {
  ColumnSelectOption,
  DataGridCellProps,
  StopEditingOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import {
  execInsertText,
  formatDateForDisplay,
  formatDateTimeForDisplay,
  formatDateToString,
  formatNumberForDisplay,
  getColumnLabel,
  getColumnVariantOptions,
  getDateCellValue,
  getNumberCellValue,
  getOptionCellValue,
  getTextCellValue,
  insertTextAtSelection,
  parseDateTime,
  parseLocalDate,
  serializeCellValue,
} from '@/components/custom/data-grid/lib/data-grid-utils';
import { TimeSelect } from '@/components/custom/time-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const CELL_BORDER_WIDTH = 1;
const CELL_EDITOR_CLASS_NAME =
  'max-w-(--radix-popover-content-available-width) rounded-none p-0 ring-inset data-open:animate-none data-closed:animate-none';

export function LongTextCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const initialValue = getTextCellValue(useCellValue(cell));
  const { value, setDraftValue, clearDraft } = useCellDraft({
    key: initialValue,
    fallback: initialValue,
    enabled: isEditing,
  });
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const editStartValueRef = React.useRef(initialValue);
  const isCancelingRef = React.useRef(false);
  const wasEditingRef = React.useRef(false);

  React.useEffect(() => {
    if (isEditing && !wasEditingRef.current) {
      editStartValueRef.current = initialValue;
      isCancelingRef.current = false;
    }
    wasEditingRef.current = isEditing;
  }, [isEditing, initialValue]);

  const debouncedSave = useDebouncedCallback((newValue: string) => {
    if (!readOnly) {
      cell.setValue(newValue);
    }
  }, 300);

  const onSave = React.useCallback(
    (options?: StopEditingOptions) => {
      debouncedSave.cancel();
      if (isCancelingRef.current) {
        cell.table.stopEditing(options);
        return;
      }
      if (!readOnly && value !== initialValue) {
        cell.setValue(value);
      }
      clearDraft();
      cell.table.stopEditing(options);
    },
    [cell, value, initialValue, readOnly, debouncedSave, clearDraft],
  );

  const onCancel = React.useCallback(() => {
    debouncedSave.cancel();
    isCancelingRef.current = true;
    clearDraft();
    const editStartValue = editStartValueRef.current;
    if (!readOnly && getTextCellValue(cell.getValue()) !== editStartValue) {
      cell.setValue(editStartValue);
    }
    cell.table.stopEditing();
  }, [cell, readOnly, debouncedSave, clearDraft]);

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      if (open && !readOnly) {
        cell.startEditing();
      } else {
        onSave();
      }
    },
    [cell, readOnly, onSave],
  );

  const onOpenFocus = React.useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.focus();
    const length = textarea.value.length;
    textarea.setSelectionRange(length, length);

    const pendingChar = getPendingChar(cell);
    if (pendingChar) {
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (textarea && document.activeElement === textarea) {
          insertTextAtSelection(textarea, pendingChar);
          textarea.scrollTop = textarea.scrollHeight;
        }
      });
    } else {
      textarea.scrollTop = textarea.scrollHeight;
    }
  }, [cell]);

  const onBlur = React.useCallback(() => onSave(), [onSave]);

  const onChange = React.useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      const newValue = event.target.value;
      setDraftValue(newValue);
      debouncedSave(newValue);
    },
    [debouncedSave, setDraftValue],
  );

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onCommit={onSave}
      onCancel={onCancel}
    >
      <CellEditorPopover
        cell={cell}
        open={isEditing}
        readOnly={readOnly}
        containerRef={containerRef}
        side="bottom"
        className="w-100"
        onOpenChange={onOpenChange}
        onOpenFocus={onOpenFocus}
        overlap
      >
        <Textarea
          aria-label={getColumnLabel(cell.column)}
          placeholder="Enter text..."
          className="max-h-75 min-h-37.5 resize-none overflow-y-auto rounded-none border-0 px-2 pt-1.75 shadow-none focus-visible:ring-1 focus-visible:ring-gray-8 focus-visible:ring-inset dark:bg-transparent"
          ref={textareaRef}
          value={value}
          onBlur={onBlur}
          onChange={onChange}
        />
      </CellEditorPopover>
      <span data-slot="data-grid-cell-content" dir="auto">
        {value}
      </span>
    </DataGridCell>
  );
}

export function NumberCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const initialValue = getNumberCellValue(useCellValue(cell));
  const { value, setDraftValue, clearDraft } = useCellDraft({
    key: initialValue,
    fallback: String(initialValue ?? ''),
    enabled: isEditing,
  });
  const inputRef = React.useRef<HTMLInputElement>(null);
  const isCancelingRef = React.useRef(false);
  const prevIsEditingRef = React.useRef(false);

  const numberMeta = getColumnVariantOptions(cell.column, 'number');
  const min = numberMeta?.min;
  const max = numberMeta?.max;
  const step = numberMeta?.step;
  const format = numberMeta?.format;
  const displayNumber = getNumberCellValue(value);
  const inputMode =
    min !== undefined && min >= 0
      ? Number.isInteger(min) && (step === undefined || Number.isInteger(step))
        ? 'numeric'
        : 'decimal'
      : undefined;

  const onSave = React.useCallback(
    (options?: StopEditingOptions) => {
      const numValue = value === '' ? null : Number(value);
      if (!readOnly && numValue !== initialValue) {
        cell.setValue(numValue);
      }
      clearDraft();
      cell.table.stopEditing(options);
    },
    [cell, initialValue, value, readOnly, clearDraft],
  );

  const onBlur = React.useCallback(() => {
    // Escape blurs too, and the typed value hasn't been cleared by then.
    if (isCancelingRef.current) {
      isCancelingRef.current = false;
      cell.table.stopEditing();
      return;
    }
    onSave();
  }, [cell, onSave]);

  const onChange = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraftValue(event.target.value);
    },
    [setDraftValue],
  );

  const onCancel = React.useCallback(() => {
    clearDraft();
    isCancelingRef.current = true;
    inputRef.current?.blur();
  }, [clearDraft]);

  React.useEffect(() => {
    const wasEditing = prevIsEditingRef.current;
    prevIsEditingRef.current = isEditing;

    if (isEditing && !wasEditing && inputRef.current) {
      isCancelingRef.current = false;
      inputRef.current.focus();

      const pendingChar = getPendingChar(cell);
      if (pendingChar) {
        inputRef.current.select();
        if (!execInsertText(pendingChar)) {
          setDraftValue(pendingChar);
        }
      }
    }
  }, [cell, isEditing, setDraftValue]);

  return (
    <DataGridCell<TData>
      {...props}
      onCommit={onSave}
      onCancel={onCancel}
      commitOnEnter
    >
      {isEditing ? (
        <input
          aria-label={getColumnLabel(cell.column)}
          type="number"
          inputMode={inputMode}
          ref={inputRef}
          min={min}
          max={max}
          step={step}
          className="w-full [appearance:textfield] border-none bg-transparent p-0 outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          defaultValue={value}
          onChange={onChange}
          onBlur={onBlur}
        />
      ) : (
        <span
          data-slot="data-grid-cell-content"
          dir="auto"
          className="tabular-nums"
        >
          {displayNumber === null
            ? ''
            : formatNumberForDisplay(displayNumber, format)}
        </span>
      )}
    </DataGridCell>
  );
}

const NO_OPTIONS: ColumnSelectOption[] = [];

export function SelectCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const value = getOptionCellValue(useCellValue(cell));
  const containerRef = React.useRef<HTMLDivElement>(null);
  const commandRef = React.useRef<HTMLDivElement>(null);
  const options =
    getColumnVariantOptions(cell.column, 'select')?.options ?? NO_OPTIONS;

  const onValueChange = React.useCallback(
    (newValue: string) => {
      if (readOnly) return;
      cell.setValue(newValue);
      cell.table.stopEditing();
    },
    [cell, readOnly],
  );

  const onOpenFocus = React.useCallback(() => {
    commandRef.current?.focus();
  }, []);

  const displayLabel = value ? getOptionLabel(options, value) : null;

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onMouseDown={isEditing ? onEditingCellMouseDown : undefined}
    >
      <CellEditorPopover
        cell={cell}
        open={isEditing}
        readOnly={readOnly}
        containerRef={containerRef}
        className="w-(--radix-popover-trigger-width) min-w-36"
        onOpenFocus={onOpenFocus}
      >
        <Command
          ref={commandRef}
          tabIndex={-1}
          className="bg-transparent p-px outline-none"
          defaultValue={value ?? undefined}
          loop
        >
          <CommandList>
            <CommandGroup className="p-1.5">
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  data-checked={option.value === value}
                  onSelect={onValueChange}
                >
                  <span>{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CellEditorPopover>
      {displayLabel ? (
        <Badge
          data-slot="data-grid-cell-content"
          dir="auto"
          variant="secondary"
          className="mt-0.5 mb-px h-auto px-1.5 py-0 leading-3.75 whitespace-pre-wrap"
        >
          {displayLabel}
        </Badge>
      ) : null}
    </DataGridCell>
  );
}

export function DateCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const withTime = cell.column.columnDef.meta?.variant === 'datetime';
  const value = getDateCellValue(useCellValue(cell));
  const containerRef = React.useRef<HTMLDivElement>(null);
  const selectedDate = withTime
    ? parseDateTime(value)
    : parseLocalDate(value) ?? undefined;
  const isInvalidDate = value !== '' && !selectedDate;

  const saveDate = React.useCallback(
    (date: Date | null) => {
      if (readOnly) return;
      if (date === null) {
        cell.setValue(null);
        return;
      }
      cell.setValue(withTime ? date.toISOString() : formatDateToString(date));
    },
    [cell, readOnly, withTime],
  );

  const onDateSelect = React.useCallback(
    (day: Date | undefined) => {
      if (!day) return;
      if (!withTime) {
        saveDate(day);
        cell.table.stopEditing();
        return;
      }
      saveDate(
        selectedDate ? applyTimeToDay({ day, time: selectedDate }) : day,
      );
    },
    [cell, withTime, selectedDate, saveDate],
  );

  const onClear = React.useCallback(() => {
    saveDate(null);
    cell.table.stopEditing();
  }, [cell, saveDate]);

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onMouseDown={isEditing ? onEditingCellMouseDown : undefined}
    >
      <CellEditorPopover
        cell={cell}
        open={isEditing}
        readOnly={readOnly}
        containerRef={containerRef}
        className="w-auto p-0"
      >
        <Calendar
          autoFocus
          className="[--cell-size:--spacing(10)]"
          mode="single"
          defaultMonth={selectedDate}
          selected={selectedDate}
          onSelect={onDateSelect}
        />
        <div className="flex flex-col gap-2 border-t border-gray-6 p-3">
          {withTime && (
            <TimeSelect
              date={selectedDate}
              disabled={readOnly}
              onChange={saveDate}
            />
          )}
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-accent-11 hover:text-accent-11!"
            disabled={!selectedDate || readOnly}
            onClick={onClear}
          >
            {t('Clear')}
          </Button>
        </div>
      </CellEditorPopover>
      <span
        data-slot="data-grid-cell-content"
        dir="auto"
        data-invalid={isInvalidDate ? '' : undefined}
        className="data-invalid:text-danger-11"
      >
        {withTime
          ? formatDateTimeForDisplay(value)
          : formatDateForDisplay(value)}
      </span>
    </DataGridCell>
  );
}

function applyTimeToDay({ day, time }: { day: Date; time: Date }): Date {
  const merged = new Date(day);
  merged.setHours(
    time.getHours(),
    time.getMinutes(),
    time.getSeconds(),
    time.getMilliseconds(),
  );
  return merged;
}

interface EditorCellProps<TData extends RowData>
  extends DataGridCellProps<TData> {
  children?: React.ReactNode;
}

export function EditorCell<TData extends RowData>({
  children,
  ...props
}: EditorCellProps<TData>) {
  const { cell, isEditing, readOnly } = props;
  const meta = cell.column.columnDef.meta;
  const Editor = meta?.editor;
  const value = useCellValue(cell);
  const pendingDraft = isEditing ? cell.table.getEditingDraft() : null;
  const {
    value: draftValue,
    setDraftValue,
    clearDraft,
  } = useCellDraft<unknown>({
    key: value,
    fallback: pendingDraft ? pendingDraft.value : value,
    enabled: isEditing,
  });
  const containerRef = React.useRef<HTMLDivElement>(null);

  const onValueChange = React.useCallback(
    (newValue: unknown) => {
      cell.table.setEditingDraft(newValue);
      setDraftValue(newValue);
    },
    [cell, setDraftValue],
  );

  const onCommit = React.useCallback(() => {
    cell.table.stopEditing();
  }, [cell]);

  const onCancel = React.useCallback(() => {
    cell.table.discardEditingDraft();
    clearDraft();
    cell.table.stopEditing();
  }, [cell, clearDraft]);

  const onEscapeKeyDown = React.useCallback(
    (event: KeyboardEvent) => {
      event.preventDefault();
      onCancel();
    },
    [onCancel],
  );

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onCancel={onCancel}
      onMouseDown={isEditing ? onEditingCellMouseDown : undefined}
    >
      {Editor ? (
        <CellEditorPopover
          cell={cell}
          open={isEditing}
          readOnly={readOnly}
          containerRef={containerRef}
          className="min-w-(--radix-popover-trigger-width)"
          onEscapeKeyDown={onEscapeKeyDown}
          onKeyDown={onCellEditorKeyDown}
        >
          <Editor
            value={draftValue}
            pendingChar={isEditing ? getPendingChar(cell) : null}
            onValueChange={onValueChange}
            onCommit={onCommit}
            onCancel={onCancel}
          />
        </CellEditorPopover>
      ) : null}
      {children ?? (
        <span data-slot="data-grid-cell-content" dir="auto">
          {serializeCellValue(value, meta)}
        </span>
      )}
    </DataGridCell>
  );
}

interface CellEditorPopoverProps<TData extends RowData>
  extends Omit<
    React.ComponentProps<typeof PopoverContent>,
    'align' | 'alignOffset' | 'sideOffset'
  > {
  cell: DataGridCellProps<TData>['cell'];
  open: boolean;
  readOnly: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onOpenChange?: (open: boolean) => void;
  onOpenFocus?: () => void;
  overlap?: boolean;
}

function CellEditorPopover<TData extends RowData>({
  cell,
  open,
  readOnly,
  containerRef,
  onOpenChange,
  onOpenFocus,
  overlap,
  className,
  ...props
}: CellEditorPopoverProps<TData>) {
  const onEditorOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (onOpenChange) {
        onOpenChange(nextOpen);
      } else {
        setCellEditing(cell, nextOpen, readOnly);
      }
    },
    [cell, readOnly, onOpenChange],
  );

  const { onPointerDownOutside, onCloseAutoFocus } =
    useCellEditorDismiss(containerRef);

  const onOpenAutoFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault();
      onOpenFocus?.();
    },
    [onOpenFocus],
  );

  return (
    <Popover open={open} onOpenChange={onEditorOpenChange}>
      <PopoverAnchor asChild>
        <div className="absolute inset-0" />
      </PopoverAnchor>
      <PopoverContent
        aria-label={getColumnLabel(cell.column)}
        data-grid-cell-editor=""
        align="start"
        sideOffset={overlap ? getOverlapOffset(cell) : 0}
        className={cn(CELL_EDITOR_CLASS_NAME, className)}
        onOpenAutoFocus={onOpenFocus ? onOpenAutoFocus : undefined}
        onPointerDownOutside={onPointerDownOutside}
        onCloseAutoFocus={onCloseAutoFocus}
        {...props}
      />
    </Popover>
  );
}

interface UseCellDraftOptions<TValue> {
  key: unknown;
  fallback: TValue;
  enabled?: boolean;
}

function useCellDraft<TValue>({
  key,
  fallback,
  enabled = true,
}: UseCellDraftOptions<TValue>) {
  const [draft, setDraft] = React.useState<{
    key: unknown;
    value: TValue;
  } | null>(null);
  const value =
    enabled && draft !== null && draft.key === key ? draft.value : fallback;

  const setDraftValue = React.useCallback(
    (newValue: TValue) => setDraft({ key, value: newValue }),
    [key],
  );

  const clearDraft = React.useCallback(() => setDraft(null), []);

  return { value, setDraftValue, clearDraft };
}

function useCellEditorDismiss(
  containerRef: React.RefObject<HTMLDivElement | null>,
) {
  const onPointerDownOutside = React.useCallback(
    (event: Event) => {
      const container = containerRef.current;
      if (event.target instanceof Node && container?.contains(event.target)) {
        event.preventDefault();
      }
    },
    [containerRef],
  );

  const onCloseAutoFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault();
      const container = containerRef.current;
      if (
        !container?.closest('[role="grid"]')?.contains(document.activeElement)
      ) {
        container?.focus();
      }
    },
    [containerRef],
  );

  return { onPointerDownOutside, onCloseAutoFocus };
}

function getOverlapOffset<TData extends RowData>(
  cell: DataGridCellProps<TData>['cell'],
) {
  return -cell.table.getRowSize() + CELL_BORDER_WIDTH;
}

function setCellEditing<TData extends RowData>(
  cell: DataGridCellProps<TData>['cell'],
  open: boolean,
  readOnly: boolean,
) {
  if (open && !readOnly) {
    cell.startEditing();
  } else {
    cell.table.stopEditing();
  }
}

function getPendingChar<TData extends RowData>(
  cell: DataGridCellProps<TData>['cell'],
) {
  return cell.table.getEditingCell()?.pendingChar ?? null;
}

function onEditingCellMouseDown(event: React.MouseEvent) {
  if (
    event.target instanceof Node &&
    event.currentTarget.contains(event.target)
  ) {
    event.preventDefault();
  }
}

function onCellEditorKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key === 'Tab' || event.key === 'Enter') event.stopPropagation();
}

function getOptionLabel(options: ColumnSelectOption[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}
