import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { t } from 'i18next';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from 'lucide-react';
import * as React from 'react';
import { NavProps, useDayPicker } from 'react-day-picker';

import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { inputClass } from '@/components/ui/input';
import { cn } from '@/lib/utils';

dayjs.extend(customParseFormat);

export function DataGridDateEditor({
  value,
  withTime,
  disabled = false,
  onChange,
  onDone,
}: DataGridDateEditorProps) {
  function selectDay(day: Date | undefined) {
    if (!day) return;
    if (!withTime) {
      onChange(day);
      onDone?.();
      return;
    }
    onChange(
      value ? dataGridCellValues.applyTimeToDay({ day, time: value }) : day,
    );
  }

  return (
    <>
      <DateTimeTextInputs
        value={value}
        withTime={withTime}
        onChange={onChange}
        onEnter={() => onDone?.()}
      />
      <Calendar
        key={value ? dayjs(value).format('YYYY-MM') : ''}
        className="[--cell-size:--spacing(10)]"
        classNames={{
          month_caption:
            'flex h-(--cell-size) w-full items-center justify-center px-20',
        }}
        components={{ Nav: MonthAndYearNav }}
        mode="single"
        defaultMonth={value}
        selected={value}
        onSelect={selectDay}
      />
      <div className="flex flex-col gap-2 border-t border-gray-6 p-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full text-accent-11 hover:text-accent-11!"
          disabled={!value || disabled}
          onClick={() => {
            onChange(null);
            onDone?.();
          }}
        >
          {t('Clear')}
        </Button>
      </div>
    </>
  );
}

function MonthAndYearNav({
  className,
  previousMonth,
  nextMonth,
  onPreviousClick,
  onNextClick,
}: NavProps) {
  const { months, goToMonth } = useDayPicker();
  const shownMonth = dayjs(months[0]?.date);

  function goToYear(yearOffset: number) {
    goToMonth(shownMonth.add(yearOffset, 'year').toDate());
  }

  return (
    <nav className={className}>
      <div className="flex">
        <NavButton label={t('Previous year')} onClick={() => goToYear(-1)}>
          <ChevronsLeftIcon />
        </NavButton>
        <NavButton
          label={t('Previous month')}
          disabled={!previousMonth}
          onClick={onPreviousClick}
        >
          <ChevronLeftIcon />
        </NavButton>
      </div>
      <div className="flex">
        <NavButton
          label={t('Next month')}
          disabled={!nextMonth}
          onClick={onNextClick}
        >
          <ChevronRightIcon />
        </NavButton>
        <NavButton label={t('Next year')} onClick={() => goToYear(1)}>
          <ChevronsRightIcon />
        </NavButton>
      </div>
    </nav>
  );
}

function NavButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      disabled={disabled}
      className="size-(--cell-size) p-0"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

export function DateTimeTextInputs({
  value,
  withTime,
  onChange,
  onEnter,
}: DateTimeTextInputsProps) {
  const valueKey = value?.getTime() ?? 'empty';
  const [invalidParts, setInvalidParts] = React.useState<DatePart[]>([]);

  function setPartInvalid({
    part,
    isInvalid,
  }: {
    part: DatePart;
    isInvalid: boolean;
  }) {
    setInvalidParts((parts) => [
      ...parts.filter((other) => other !== part),
      ...(isInvalid ? [part] : []),
    ]);
  }

  return (
    <div className="border-b border-gray-6 p-2">
      <div
        data-slot="date-time-input"
        className={cn(
          inputClass,
          'h-8 items-center gap-2 px-2 focus-within:ring-[1px] focus-within:ring-gray-8/50',
          invalidParts.length > 0 && 'border-danger-9 ring-danger-9/20',
        )}
      >
        <DatePartInput
          key={`date-${valueKey}`}
          autoFocus
          ariaLabel={t('Date')}
          text={value ? dayjs(value).format(DATE_DISPLAY_FORMAT) : ''}
          parse={(text) => parseDateText({ text, current: value })}
          onChange={onChange}
          onEnter={onEnter}
          onInvalidChange={(isInvalid) =>
            setPartInvalid({ part: DatePart.DATE, isInvalid })
          }
        />
        {withTime && (
          <>
            <div aria-hidden="true" className="h-4 w-px shrink-0 bg-gray-6" />
            <DatePartInput
              key={`time-${valueKey}`}
              ariaLabel={t('Time')}
              text={value ? dayjs(value).format(TIME_DISPLAY_FORMAT) : ''}
              parse={(text) => parseTimeText({ text, current: value })}
              onChange={onChange}
              onEnter={onEnter}
              onInvalidChange={(isInvalid) =>
                setPartInvalid({ part: DatePart.TIME, isInvalid })
              }
            />
          </>
        )}
      </div>
    </div>
  );
}

function DatePartInput({
  autoFocus,
  ariaLabel,
  text: initialText,
  parse,
  onChange,
  onEnter,
  onInvalidChange,
}: DatePartInputProps) {
  const [text, setText] = React.useState(initialText);
  const [isInvalid, setIsInvalid] = React.useState(false);

  function markInvalid(nextIsInvalid: boolean) {
    setIsInvalid(nextIsInvalid);
    onInvalidChange(nextIsInvalid);
  }

  function apply(): boolean {
    const parsed = text.trim() === '' ? null : parse(text);
    if (parsed === undefined) {
      markInvalid(true);
      return false;
    }
    markInvalid(false);
    if (text !== initialText) {
      onChange(parsed);
    }
    return true;
  }

  return (
    <input
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      aria-invalid={isInvalid || undefined}
      placeholder={ariaLabel}
      value={text}
      className="w-0 min-w-0 flex-1 bg-transparent outline-none placeholder:text-gray-11"
      onChange={(event) => {
        setText(event.target.value);
        if (isInvalid) {
          markInvalid(false);
        }
      }}
      onBlur={apply}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (apply()) {
          onEnter();
        }
      }}
    />
  );
}

function parseDateText({
  text,
  current,
}: {
  text: string;
  current: Date | undefined;
}): Date | undefined {
  const trimmed = text.trim();
  const day = dataGridCellValues.parseLocalDate(trimmed) ?? new Date(trimmed);
  if (Number.isNaN(day.getTime())) {
    return undefined;
  }
  return dayjs(day)
    .hour(current ? current.getHours() : 0)
    .minute(current ? current.getMinutes() : 0)
    .second(0)
    .millisecond(0)
    .toDate();
}

function parseTimeText({
  text,
  current,
}: {
  text: string;
  current: Date | undefined;
}): Date | undefined {
  const time = dayjs(text.trim(), TIME_INPUT_FORMATS, true);
  if (!time.isValid()) {
    return undefined;
  }
  return dayjs(current ?? new Date())
    .hour(time.hour())
    .minute(time.minute())
    .second(0)
    .millisecond(0)
    .toDate();
}

enum DatePart {
  DATE = 'DATE',
  TIME = 'TIME',
}

const DATE_DISPLAY_FORMAT = 'MMM D, YYYY';
const TIME_DISPLAY_FORMAT = 'h:mm A';
const TIME_INPUT_FORMATS = [
  'H',
  'HH',
  'H:mm',
  'HH:mm',
  'H.mm',
  'HH.mm',
  'h A',
  'hh A',
  'hA',
  'h:mm A',
  'hh:mm A',
  'h:mmA',
  'h a',
  'ha',
  'h:mm a',
  'h:mma',
];

type DataGridDateEditorProps = {
  value: Date | undefined;
  withTime: boolean;
  disabled?: boolean;
  onChange: (date: Date | null) => void;
  onDone?: () => void;
};

type DateTimeTextInputsProps = {
  value: Date | undefined;
  withTime: boolean;
  onChange: (date: Date | null) => void;
  onEnter: () => void;
};

type DatePartInputProps = {
  autoFocus?: boolean;
  ariaLabel: string;
  text: string;
  parse: (text: string) => Date | undefined;
  onChange: (date: Date | null) => void;
  onEnter: () => void;
  onInvalidChange: (isInvalid: boolean) => void;
};
