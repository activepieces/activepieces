'use client';

import type { RowData } from '@tanstack/react-table';
import { t } from 'i18next';
import * as React from 'react';

import {
  DataGridCell,
  useCellValue,
} from '@/components/custom/data-grid/data-grid-cell';
import {
  CellEditorPopover,
  cellEditor,
} from '@/components/custom/data-grid/data-grid-cell-editor';
import { DataGridDateEditor } from '@/components/custom/data-grid/data-grid-date-inputs';
import { useDebouncedCallback } from '@/components/custom/data-grid/hooks/use-debounced-callback';
import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type {
  ColumnSelectOption,
  DataGridCellProps,
  StopEditingOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { Badge } from '@/components/ui/badge';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
export function LongTextCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const initialValue = dataGridCellValues.getTextCellValue(useCellValue(cell));
  const { value, setDraftValue, clearDraft } = cellEditor.useCellDraft({
    key: initialValue,
    fallback: initialValue,
    editStartValue: `${initialValue}${cellEditor.getPendingChar(cell) ?? ''}`,
    enabled: isEditing,
  });
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const debouncedSave = useDebouncedCallback((newValue: string) => {
    if (!readOnly) {
      cell.setValue(newValue);
    }
  }, 300);

  const onSave = React.useCallback(
    (options?: StopEditingOptions) => {
      debouncedSave.cancel();
      if (!cell.getIsEditing()) return;
      if (!readOnly && value !== initialValue) {
        cell.setValue(value);
      }
      clearDraft();
      cell.table.stopEditing(options);
    },
    [cell, value, initialValue, readOnly, debouncedSave, clearDraft],
  );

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
    textarea.scrollTop = textarea.scrollHeight;
  }, []);

  const onBlur = React.useCallback(() => onSave(), [onSave]);

  const onEscapeKeyDown = React.useCallback(
    (event: KeyboardEvent) => {
      event.preventDefault();
      onSave();
    },
    [onSave],
  );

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
      onCancel={onSave}
      commitOnEnter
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
        onEscapeKeyDown={onEscapeKeyDown}
        overlap
        anchorAtEditStart
      >
        <Textarea
          aria-label={dataGridColumnLayout.getColumnLabel(cell.column)}
          placeholder={t('Enter text...')}
          maxRows={Infinity}
          className="max-h-75 min-h-9 resize-none overflow-y-auto rounded-none border-0 px-2 pt-1.75 pb-2 shadow-none focus-visible:ring-1 focus-visible:ring-gray-8 focus-visible:ring-inset dark:bg-transparent"
          ref={textareaRef}
          value={value}
          onBlur={onBlur}
          onChange={onChange}
        />
      </CellEditorPopover>
      <span
        data-slot="data-grid-cell-content"
        dir="auto"
        className={cn(isEditing && 'invisible')}
      >
        {value}
      </span>
    </DataGridCell>
  );
}

export function NumberCell<TData extends RowData>(
  props: DataGridCellProps<TData>,
) {
  const { cell, isEditing, readOnly } = props;
  const initialValue = dataGridCellValues.getNumberCellValue(
    useCellValue(cell),
  );
  const { value, setDraftValue, clearDraft } = cellEditor.useCellDraft({
    key: initialValue,
    fallback: isEditing
      ? dataGridCellValues.formatNumberForEditing(initialValue)
      : '',
    editStartValue: isEditing
      ? dataGridCellValues.getNumberEditStartText({
          value: initialValue,
          pendingChar: cellEditor.getPendingChar(cell),
        })
      : undefined,
    enabled: isEditing,
  });

  const onSave = React.useCallback(
    (options?: StopEditingOptions) => {
      if (!cell.getIsEditing()) return;
      const numValue = dataGridCellValues.parseNumberText(value);
      if (!readOnly && numValue !== undefined && numValue !== initialValue) {
        cell.setValue(numValue);
      }
      clearDraft();
      cell.table.stopEditing(options);
    },
    [cell, initialValue, value, readOnly, clearDraft],
  );

  const onBlur = React.useCallback(() => onSave(), [onSave]);

  const onChange = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const isComposing =
        event.nativeEvent instanceof InputEvent &&
        event.nativeEvent.isComposing;
      if (
        isComposing ||
        dataGridCellValues.getIsNumberText(event.target.value)
      ) {
        setDraftValue(event.target.value);
      }
    },
    [setDraftValue],
  );

  const valueBeforeCompositionRef = React.useRef(value);

  const onCompositionStart = React.useCallback(() => {
    valueBeforeCompositionRef.current = value;
  }, [value]);

  const onCompositionEnd = React.useCallback(
    (event: React.CompositionEvent<HTMLInputElement>) => {
      if (!dataGridCellValues.getIsNumberText(event.currentTarget.value)) {
        setDraftValue(valueBeforeCompositionRef.current);
      }
    },
    [setDraftValue],
  );

  const focusInputAtEnd = React.useCallback(
    (input: HTMLInputElement | null) => {
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
    [],
  );

  return (
    <DataGridCell<TData>
      {...props}
      onCommit={onSave}
      onCancel={onSave}
      commitOnEnter
    >
      {isEditing ? (
        <input
          ref={focusInputAtEnd}
          aria-label={dataGridColumnLayout.getColumnLabel(cell.column)}
          type="text"
          className="w-full border-none bg-transparent p-0 outline-none"
          value={value}
          onChange={onChange}
          onCompositionStart={onCompositionStart}
          onCompositionEnd={onCompositionEnd}
          onBlur={onBlur}
        />
      ) : (
        <span
          data-slot="data-grid-cell-content"
          dir="auto"
          className="tabular-nums"
        >
          {initialValue === null
            ? ''
            : dataGridCellValues.formatNumberForDisplay(initialValue)}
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
  const value = dataGridCellValues.getOptionCellValue(useCellValue(cell));
  const containerRef = React.useRef<HTMLDivElement>(null);
  const commandRef = React.useRef<HTMLDivElement>(null);
  const meta = cell.column.columnDef.meta;
  const options = meta?.variant === 'select' ? meta.options : NO_OPTIONS;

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
      onMouseDown={isEditing ? cellEditor.onEditingCellMouseDown : undefined}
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
  const value = dataGridCellValues.getDateCellValue(useCellValue(cell));
  const containerRef = React.useRef<HTMLDivElement>(null);
  const selectedDate = withTime
    ? dataGridCellValues.parseDateTime(value)
    : dataGridCellValues.parseLocalDate(value) ?? undefined;
  const isInvalidDate = value !== '' && !selectedDate;

  const saveDate = React.useCallback(
    (date: Date | null) => {
      if (readOnly) return;
      if (date === null) {
        cell.setValue(null);
        return;
      }
      cell.setValue(
        withTime
          ? date.toISOString()
          : dataGridCellValues.formatDateToString(date),
      );
    },
    [cell, readOnly, withTime],
  );

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onMouseDown={isEditing ? cellEditor.onEditingCellMouseDown : undefined}
    >
      <CellEditorPopover
        cell={cell}
        open={isEditing}
        readOnly={readOnly}
        containerRef={containerRef}
        className="w-auto p-0"
      >
        <DataGridDateEditor
          value={selectedDate}
          withTime={withTime}
          disabled={readOnly}
          onChange={saveDate}
          onDone={() => cell.table.stopEditing()}
        />
      </CellEditorPopover>
      <span
        data-slot="data-grid-cell-content"
        dir="auto"
        data-invalid={isInvalidDate ? '' : undefined}
        className="data-invalid:text-danger-11"
      >
        {withTime
          ? dataGridCellValues.formatDateTimeForDisplay(value)
          : dataGridCellValues.formatDateForDisplay(value)}
      </span>
    </DataGridCell>
  );
}

function getOptionLabel(options: ColumnSelectOption[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}
