import {
  addDays,
  addWeeks,
  differenceInCalendarDays,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  nextMonday,
  startOfDay,
  startOfWeek,
} from 'date-fns';
import { t } from 'i18next';
import { ComponentProps, useState } from 'react';
import { CustomComponents, DateRange } from 'react-day-picker';

import { Calendar, CalendarDayButton } from '@/components/ui/calendar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function DateQuestionInput({
  mode,
  futureOnly,
  value,
  labelId,
  onChange,
}: {
  mode: 'single' | 'range';
  futureOnly: boolean;
  value: unknown;
  labelId: string;
  onChange: (next: { display: string; value: unknown }) => void;
}) {
  const today = startOfDay(new Date());
  const weekStartsOn = firstDayOfWeek();
  const single = value instanceof Date ? value : undefined;
  const range = isDateRange(value) ? value : undefined;
  const [month, setMonth] = useState(single ?? range?.from ?? today);
  const shortcuts =
    mode === 'single'
      ? dayShortcuts(today)
      : rangeShortcuts({ today, weekStartsOn, futureOnly });

  function pickDay(date: Date | undefined) {
    onChange({ display: date ? format(date, 'MMM d, yyyy') : '', value: date });
  }

  function pickRange(next: DateRange) {
    onChange({ display: formatRange(next), value: next });
  }

  function pickRangeDay(date: Date) {
    const from = range?.from;
    if (!from || range?.to) pickRange({ from: date, to: undefined });
    else if (date < from) pickRange({ from: date, to: from });
    else pickRange({ from, to: date });
  }

  function pickShortcut(shortcut: Shortcut) {
    setMonth(shortcut.from);
    if (mode === 'single') pickDay(shortcut.from);
    else pickRange({ from: shortcut.from, to: shortcut.to });
  }

  const isPicked = (shortcut: Shortcut) =>
    mode === 'single'
      ? !!single && isSameDay(single, shortcut.from)
      : !!range?.from &&
        !!range.to &&
        isSameDay(range.from, shortcut.from) &&
        isSameDay(range.to, shortcut.to);

  const calendarProps = {
    month,
    onMonthChange: setMonth,
    startMonth: futureOnly ? today : undefined,
    weekStartsOn,
    disabled: futureOnly ? { before: today } : undefined,
    className: 'w-full bg-transparent p-0 [--cell-size:--spacing(7)]',
    classNames: CALENDAR_CLASS_NAMES,
    components: futureOnly ? FUTURE_COMPONENTS : CALENDAR_COMPONENTS,
  };

  return (
    <div className="flex flex-col gap-3 @chat-md/chat:flex-row @chat-md/chat:gap-4">
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex flex-wrap gap-1.5 @chat-md/chat:w-52 @chat-md/chat:shrink-0 @chat-md/chat:flex-col @chat-md/chat:flex-nowrap @chat-md/chat:gap-1"
      >
        {shortcuts.map((shortcut) => {
          const picked = isPicked(shortcut);
          return (
            <button
              key={shortcut.label}
              type="button"
              aria-pressed={picked}
              onClick={() => pickShortcut(shortcut)}
              className={cn(
                'flex h-[30px] items-center justify-between gap-2 whitespace-nowrap rounded-full border border-gray-6 px-3 text-[13px] text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0 @chat-md/chat:h-9 @chat-md/chat:rounded-lg @chat-md/chat:px-3',
                picked &&
                  'border-accent-5 bg-accent-2 font-medium text-accent-11 hover:bg-accent-2',
              )}
            >
              {shortcut.label}
              <span
                className={cn(
                  'hidden text-xs font-normal @chat-md/chat:inline',
                  picked ? 'text-accent-11' : 'text-gray-11',
                )}
              >
                {mode === 'single'
                  ? format(shortcut.from, 'EEE, MMM d')
                  : formatShortRange(shortcut.from, shortcut.to)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="min-w-0 flex-1 rounded-[10px] bg-gray-2 p-2">
        {mode === 'single' ? (
          <Calendar
            {...calendarProps}
            mode="single"
            selected={single}
            onSelect={pickDay}
          />
        ) : (
          <Calendar
            {...calendarProps}
            mode="range"
            selected={range}
            onSelect={(_, date) => pickRangeDay(date)}
          />
        )}
      </div>
    </div>
  );
}

export function dateQuestionMeta(
  mode: 'single' | 'range',
  value: unknown,
): string {
  const today = startOfDay(new Date());
  if (mode === 'single') {
    if (!(value instanceof Date)) return t('Pick a shortcut or any date');
    const days = differenceInCalendarDays(value, today);
    const relative = new Intl.RelativeTimeFormat(undefined, {
      numeric: 'auto',
    }).format(days, 'day');
    return `${format(value, 'EEE, MMM d')} · ${relative}`;
  }
  if (!isDateRange(value) || !value.from) {
    return t('Pick a shortcut or any two dates');
  }
  if (!value.to) {
    return `${format(value.from, 'EEE, MMM d')} · ${t('Pick the last day')}`;
  }
  const days = new Intl.NumberFormat(undefined, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  }).format(differenceInCalendarDays(value.to, value.from) + 1);
  return `${formatShortRange(value.from, value.to)} · ${days}`;
}

type Shortcut = { label: string; from: Date; to: Date };
type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const NAV_BUTTON =
  'inline-flex size-6 items-center justify-center rounded-md text-gray-11 outline-none hover:text-gray-12 focus-visible:ring-1 focus-visible:ring-gray-8 aria-disabled:pointer-events-none aria-disabled:text-gray-8 [&>svg]:size-3.5';

const CALENDAR_CLASS_NAMES = {
  root: 'w-full',
  months: 'relative flex w-full flex-col',
  month: 'flex w-full flex-col gap-0.5',
  nav: 'absolute top-0.5 right-1 flex items-center gap-0.5',
  button_previous: NAV_BUTTON,
  button_next: NAV_BUTTON,
  month_caption: 'flex h-7 items-center px-1.5',
  caption_label: 'text-[13px] font-medium text-gray-12 select-none',
  weekdays: 'flex',
  weekday: 'flex-1 text-[11px] leading-5 font-normal text-gray-9 select-none',
  week: 'flex w-full',
  day: 'group/day relative h-7 flex-1 p-0 text-center select-none',
  day_button:
    'h-7 w-full min-w-0 aspect-auto rounded-[7px] border border-transparent text-[13px] leading-4 font-normal text-gray-12 hover:bg-gray-4 disabled:opacity-100 group-data-[focused=true]/day:border-transparent group-data-[focused=true]/day:ring-0 transition-colors duration-(--dur-micro) focus-visible:border-transparent focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0 data-[selected-single=true]:hover:bg-accent-9 data-[range-start=true]:hover:bg-accent-9 data-[range-end=true]:hover:bg-accent-9 group-data-[today=true]/day:border-accent-5 group-data-[today=true]/day:font-semibold group-data-[today=true]/day:text-accent-11 data-[selected-single=true]:font-semibold data-[selected-single=true]:text-on-accent data-[range-start=true]:font-semibold data-[range-end=true]:font-semibold data-[range-middle=true]:bg-transparent data-[range-middle=true]:hover:bg-accent-4',
  range_start: 'rounded-l-[7px] bg-accent-3',
  range_middle: 'bg-accent-3 first:rounded-l-[7px] last:rounded-r-[7px]',
  range_end: 'rounded-r-[7px] bg-accent-3',
  today: '',
  outside: '[&>button]:text-gray-11',
  disabled: '[&_button]:text-gray-8',
  hidden: 'invisible',
};

const CALENDAR_COMPONENTS = { DayButton: QuestionDayButton };
const FUTURE_COMPONENTS = { ...CALENDAR_COMPONENTS, Week: FutureWeek };

const SUNDAY_REGIONS = new Set(
  'AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(
    ' ',
  ),
);
const SATURDAY_REGIONS = new Set(
  'AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '),
);

function firstDayOfWeek(): WeekDay {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const firstDay = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay;
  if (firstDay !== undefined) return (firstDay % 7) as WeekDay;
  const region = locale.maximize().region ?? '';
  if (SUNDAY_REGIONS.has(region)) return 0;
  if (SATURDAY_REGIONS.has(region)) return 6;
  return 1;
}

function dayShortcuts(today: Date): Shortcut[] {
  return [
    { label: t('Today'), from: today, to: today },
    { label: t('Tomorrow'), from: addDays(today, 1), to: addDays(today, 1) },
    { label: t('Next Monday'), from: nextMonday(today), to: nextMonday(today) },
    { label: t('In a week'), from: addDays(today, 7), to: addDays(today, 7) },
  ];
}

function rangeShortcuts({
  today,
  weekStartsOn,
  futureOnly,
}: {
  today: Date;
  weekStartsOn: WeekDay;
  futureOnly: boolean;
}): Shortcut[] {
  const nextWeek = startOfWeek(addWeeks(today, 1), { weekStartsOn });
  return [
    {
      label: t('This week'),
      from: futureOnly ? today : startOfWeek(today, { weekStartsOn }),
      to: endOfWeek(today, { weekStartsOn }),
    },
    {
      label: t('Next week'),
      from: nextWeek,
      to: endOfWeek(nextWeek, { weekStartsOn }),
    },
    { label: t('Next 7 days'), from: today, to: addDays(today, 6) },
  ];
}

function FutureWeek({
  week,
  className,
  ...props
}: ComponentProps<CustomComponents['Week']>) {
  const today = startOfDay(new Date());
  const past = week.days.every((day) => day.date < today);
  return <tr {...props} className={cn(className, past && 'hidden')} />;
}

function QuestionDayButton(props: ComponentProps<typeof CalendarDayButton>) {
  const { day, modifiers, children } = props;
  const label =
    day.outside && day.date.getDate() === 1
      ? format(day.date, 'MMM d')
      : children;
  const button = <CalendarDayButton {...props}>{label}</CalendarDayButton>;
  if (!modifiers.disabled) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex w-full">{button}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{t('Pick today or later')}</TooltipContent>
    </Tooltip>
  );
}

function isDateRange(value: unknown): value is DateRange {
  return !!value && typeof value === 'object' && 'from' in value;
}

function formatShortRange(from: Date, to: Date): string {
  return isSameMonth(from, to)
    ? `${format(from, 'MMM d')} – ${format(to, 'd')}`
    : `${format(from, 'MMM d')} – ${format(to, 'MMM d')}`;
}

function formatRange(range: DateRange): string {
  if (!range.from) return '';
  if (!range.to) return '';
  const fromFormat =
    range.from.getFullYear() === range.to.getFullYear()
      ? 'MMM d'
      : 'MMM d, yyyy';
  return `${format(range.from, fromFormat)} – ${format(
    range.to,
    'MMM d, yyyy',
  )}`;
}
