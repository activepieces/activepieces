import { FieldType, isNil, TableV2FieldResponse } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { CalendarIcon, ChevronDown, ChevronUp, XIcon } from 'lucide-react';
import { useImperativeHandle, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { DateTimeTextInputs } from '@/components/custom/data-grid/data-grid-date-inputs';
import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { LeaveWithoutSavingDialog } from '@/components/custom/leave-without-saving';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';

import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tableV2FieldType } from '../lib/table-v2-field-type';
import { tableV2GridRows } from '../lib/table-v2-grid-rows';

import { TableV2OptionBadge } from './table-v2-option-badge';

export function TableV2RecordSheet({
  open,
  onOpenChange,
  record,
}: TableV2RecordSheetProps) {
  const formRef = useRef<RecordFormHandle>(null);

  function close() {
    if (isNil(formRef.current)) {
      onOpenChange(false);
      return;
    }
    formRef.current.requestLeave(() => onOpenChange(false));
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}
    >
      <SheetContent
        overlayClassName="bg-transparent"
        hideCloseButton
        className="flex w-full flex-col gap-0 p-0 sm:w-[480px] sm:max-w-[480px]"
        data-testid="table-v2-record-sheet"
      >
        <RecordForm
          key={
            record.type === RecordSheetType.EXISTING
              ? `${open}-${record.recordId}`
              : `${open}`
          }
          ref={formRef}
          record={record}
          onClose={close}
          onDone={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

function RecordForm({ record, onClose, onDone, ref }: RecordFormProps) {
  const fields = tablesV2UiHooks.useLoadedFields();
  const { hiddenFieldIds } = tablesV2UiHooks.useHiddenFieldIds();
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(z.record(z.string(), z.string())),
    defaultValues: toFormValues({
      fields,
      initialValues:
        record.type === RecordSheetType.NEW
          ? record.initialValues
          : record.values,
    }),
    mode: 'onChange',
  });
  const { isDirty, dirtyFields } = form.formState;

  function requestLeave(leave: () => void) {
    if (isDirty) {
      setPendingLeave(() => leave);
      return;
    }
    leave();
  }

  useImperativeHandle(ref, () => ({ requestLeave }));

  function onSubmit(values: FormValues) {
    if (record.type === RecordSheetType.NEW) {
      record.onCreate({
        recordFields: toRecordFields({ fields, values }),
        onCreated: onDone,
      });
      return;
    }
    record.onUpdate({
      recordId: record.recordId,
      recordFields: Object.fromEntries(
        Object.keys(dirtyFields).map((fieldId) => [fieldId, values[fieldId]]),
      ),
    });
    onDone();
  }

  return (
    <Form {...form}>
      <LeaveWithoutSavingDialog
        open={!isNil(pendingLeave)}
        onKeepEditing={() => setPendingLeave(null)}
        onDiscard={() => {
          setPendingLeave(null);
          pendingLeave?.();
        }}
      />
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <SheetHeader className="shrink-0 flex-row items-start gap-2 border-b px-6 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {record.type === RecordSheetType.NEW ? (
              <>
                <SheetTitle>{t('New record')}</SheetTitle>
                <SheetDescription>
                  {t('The new record goes to the bottom of the table.')}
                </SheetDescription>
              </>
            ) : (
              <>
                <SheetTitle className="truncate">
                  {tableV2GridRows.findRecordTitle({
                    fields,
                    hiddenFieldIds,
                    values: record.values,
                  }) ??
                    t('Editing record {recordNumber}', {
                      recordNumber: record.recordNumber,
                    })}
                </SheetTitle>
                <SheetDescription>
                  {isNil(record.totalCount)
                    ? t('Record {recordNumber}. Changes apply when you save.', {
                        recordNumber: record.recordNumber,
                      })
                    : t(
                        'Record {recordNumber} of {totalCount, number}. Changes apply when you save.',
                        {
                          recordNumber: record.recordNumber,
                          totalCount: record.totalCount,
                        },
                      )}
                </SheetDescription>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {record.type === RecordSheetType.EXISTING && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Previous record')}
                  disabled={isNil(record.onPrevious)}
                  onClick={() =>
                    record.onPrevious && requestLeave(record.onPrevious)
                  }
                >
                  <ChevronUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Next record')}
                  disabled={isNil(record.onNext)}
                  onClick={() => record.onNext && requestLeave(record.onNext)}
                >
                  <ChevronDown />
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('Close')}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          </div>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-4 px-6 py-4">
            {fields.length === 0 && (
              <p className="text-sm text-gray-11">
                {t('This table has no fields yet.')}
              </p>
            )}
            {fields.map((field) => (
              <FormField
                key={field.externalId}
                control={form.control}
                name={field.externalId}
                render={({ field: formField }) => (
                  <FormItem>
                    <FieldLabel field={field} />
                    <FormControl>
                      <FieldInput
                        field={field}
                        value={formField.value ?? ''}
                        onChange={formField.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </div>
        </ScrollArea>
        <SheetFooter className="shrink-0 flex-row justify-end border-t px-6 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            loading={record.type === RecordSheetType.NEW && record.isCreating}
            data-testid="table-v2-record-sheet-save"
          >
            {t('Save')}
          </Button>
        </SheetFooter>
      </form>
    </Form>
  );
}

function FieldLabel({ field }: { field: TableV2FieldResponse }) {
  const FieldIcon = tableV2FieldType.findFieldTypeIcon(field.type);
  return (
    <FormLabel className="flex items-center gap-1.5 text-gray-11">
      <FieldIcon className="size-3.5" />
      {field.name}
    </FormLabel>
  );
}

function FieldInput({ field, value, onChange, ...props }: FieldInputProps) {
  switch (field.type) {
    case FieldType.TEXT:
      return (
        <Textarea
          {...props}
          rows={2}
          className="min-h-9 resize-y"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case FieldType.NUMBER:
      return (
        <Input
          {...props}
          type="number"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case FieldType.DATE:
    case FieldType.DATETIME:
      return (
        <DateInput
          {...props}
          withTime={field.type === FieldType.DATETIME}
          value={value}
          onChange={onChange}
        />
      );
    case FieldType.STATIC_DROPDOWN:
      return (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...props} className="w-full">
            <SelectValue placeholder={t('Select an option')} />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((option) => (
              <SelectItem key={option.id} value={option.value}>
                <TableV2OptionBadge value={option.value} color={option.color} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
  }
}

function DateInput({ withTime, value, onChange, ...props }: DateInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedDate = withTime
    ? dataGridCellValues.parseDateTime(value)
    : dataGridCellValues.parseLocalDate(value) ?? undefined;

  function save(date: Date | null) {
    if (date === null) {
      onChange('');
      return;
    }
    onChange(
      withTime
        ? date.toISOString()
        : dataGridCellValues.formatDateToString(date),
    );
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          {...props}
          type="button"
          variant="outline"
          className="w-full justify-start font-normal"
        >
          <CalendarIcon className="text-gray-11" />
          {value === '' ? (
            <span className="text-gray-11">{t('Pick a date')}</span>
          ) : withTime ? (
            dataGridCellValues.formatDateTimeForDisplay(value)
          ) : (
            dataGridCellValues.formatDateForDisplay(value)
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <DateTimeTextInputs
          value={selectedDate}
          withTime={withTime}
          onChange={save}
          onEnter={() => setIsOpen(false)}
        />
        <Calendar
          key={
            selectedDate
              ? dataGridCellValues.formatDateToString(selectedDate).slice(0, 7)
              : ''
          }
          mode="single"
          defaultMonth={selectedDate}
          selected={selectedDate}
          onSelect={(day) => {
            if (!day) {
              return;
            }
            save(day);
            if (!withTime) {
              setIsOpen(false);
            }
          }}
        />
        <div className="flex flex-col gap-2 border-t border-gray-6 p-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={value === ''}
            onClick={() => {
              save(null);
              setIsOpen(false);
            }}
          >
            {t('Clear')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function toFormValues({
  fields,
  initialValues,
}: {
  fields: TableV2FieldResponse[];
  initialValues: Record<string, unknown>;
}): FormValues {
  return Object.fromEntries(
    fields.map((field) => {
      const value = initialValues[field.externalId];
      return [
        field.externalId,
        typeof value === 'string' || typeof value === 'number'
          ? String(value)
          : '',
      ];
    }),
  );
}

function toRecordFields({
  fields,
  values,
}: {
  fields: TableV2FieldResponse[];
  values: FormValues;
}): Record<string, unknown> {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field.externalId] ?? '';
      if (value === '') {
        return [];
      }
      return [
        [
          field.externalId,
          field.type === FieldType.NUMBER ? Number(value) : value,
        ],
      ];
    }),
  );
}

type FormValues = Record<string, string>;

type RecordFormHandle = {
  requestLeave: (leave: () => void) => void;
};

type NewRecord = {
  type: RecordSheetType.NEW;
  initialValues: Record<string, unknown>;
  isCreating: boolean;
  onCreate: (params: {
    recordFields: Record<string, unknown>;
    onCreated: () => void;
  }) => void;
};

type ExistingRecord = {
  type: RecordSheetType.EXISTING;
  recordId: string;
  values: Record<string, unknown>;
  recordNumber: number;
  totalCount: number | null;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onUpdate: (params: {
    recordId: string;
    recordFields: Record<string, string>;
  }) => void;
};

type TableV2RecordSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: NewRecord | ExistingRecord;
};

type RecordFormProps = {
  record: NewRecord | ExistingRecord;
  onClose: () => void;
  onDone: () => void;
  ref: React.Ref<RecordFormHandle>;
};

type FieldInputProps = {
  field: TableV2FieldResponse;
  value: string;
  onChange: (value: string) => void;
};

type DateInputProps = {
  withTime: boolean;
  value: string;
  onChange: (value: string) => void;
};

export enum RecordSheetType {
  NEW = 'NEW',
  EXISTING = 'EXISTING',
}
