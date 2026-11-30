import { addDays, format, isSameDay, nextMonday, startOfDay } from 'date-fns';
import { t } from 'i18next';
import { ChevronDown, Clock } from 'lucide-react';
import { motion, useIsPresent } from 'motion/react';
import {
  KeyboardEvent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { DateRange } from 'react-day-picker';
import { createPortal } from 'react-dom';

import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { chatDom } from '@/features/chat/lib/chat-dom';
import {
  MultiQuestion,
  RichOption,
} from '@/features/chat/lib/chat-store-types';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

import { normalizeHex } from '../../lib/normalize-hex';
import { parseTime } from '../../lib/parse-time';
import { ChoiceRow } from '../chat-ui/choice-row';

import { ChoiceLead } from './question-icon';

export function RichQuestionInput({
  question,
  fieldId,
  labelId,
  describedBy,
  displayValue,
  value,
  draft,
  slot,
  onDraftChange,
  onChange,
  onSubmit,
}: {
  question: MultiQuestion;
  fieldId: string;
  labelId: string;
  describedBy?: string;
  displayValue: string;
  value: unknown;
  draft: string | undefined;
  slot: HTMLElement | null;
  onDraftChange: (next: string | undefined) => void;
  onChange: (next: { display: string; value: unknown }) => void;
  onSubmit: () => void;
}) {
  useEffect(() => {
    if (value !== undefined) return;
    if (question.type === 'slider') {
      const initial =
        question.defaultValue ?? Math.round((question.min + question.max) / 2);
      onChange({
        display: formatSliderDisplay(initial, question.unit),
        value: initial,
      });
    }
    if (question.type === 'color') {
      const initial = question.presets?.length
        ? resolveSwatches(question.presets)[0]
        : DEFAULT_COLOR;
      onChange({ display: initial, value: initial });
    }
  }, [question, value, onChange]);

  switch (question.type) {
    case 'multi_choice': {
      const selected = Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string')
        : [];
      return (
        <MultiChoiceInput
          options={question.options}
          value={selected}
          labelId={labelId}
          describedBy={describedBy}
          onSubmit={onSubmit}
          onChange={(next) =>
            onChange({ display: next.join(', '), value: next })
          }
        />
      );
    }
    case 'date':
      return (
        <DateInput
          mode="single"
          value={value}
          labelId={labelId}
          describedBy={describedBy}
          onChange={onChange}
        />
      );
    case 'date_range':
      return (
        <DateInput
          mode="range"
          value={value}
          labelId={labelId}
          describedBy={describedBy}
          onChange={onChange}
        />
      );
    case 'time':
      return (
        <TimeInput
          value={typeof value === 'string' ? value : ''}
          fieldId={fieldId}
          labelId={labelId}
          describedBy={describedBy}
          draft={draft}
          slot={slot}
          onDraftChange={onDraftChange}
          onChange={onChange}
          onSubmit={onSubmit}
        />
      );
    case 'slider': {
      const current =
        typeof value === 'number'
          ? value
          : question.defaultValue ??
            Math.round((question.min + question.max) / 2);
      return (
        <SliderInput
          min={question.min}
          max={question.max}
          step={question.step}
          unit={question.unit}
          value={current}
          labelId={labelId}
          describedBy={describedBy}
          slot={slot}
          onChange={(next) =>
            onChange({
              display: formatSliderDisplay(next, question.unit),
              value: next,
            })
          }
        />
      );
    }
    case 'color': {
      const current =
        typeof value === 'string' ? value : displayValue || DEFAULT_COLOR;
      return (
        <ColorInput
          value={current}
          swatches={resolveSwatches(question.presets)}
          labelId={labelId}
          describedBy={describedBy}
          draft={draft}
          slot={slot}
          onDraftChange={onDraftChange}
          onChange={onChange}
          onSubmit={onSubmit}
        />
      );
    }
    default:
      return null;
  }
}

type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const DEFAULT_COLOR = '#6E41E2';
const MAX_SWATCHES = 8;
const BOARD_SWATCHES = ['#6E41E2', '#16A34A', '#F97316', '#DC2626', '#2563EB'];
const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const hours = String(Math.floor(i / 2)).padStart(2, '0');
  return `${hours}:${i % 2 === 0 ? '00' : '30'}`;
});
const WORKDAY_START = '09:00';
const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});
const SUNDAY_REGIONS = new Set(
  'AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(
    ' ',
  ),
);
const SATURDAY_REGIONS = new Set(
  'AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '),
);

const CALENDAR_CLASS_NAMES = {
  root: 'w-full @[520px]:w-[312px]',
  months: 'relative flex w-full flex-col',
  month: 'flex w-full flex-col gap-1',
  nav: 'absolute top-0 right-1 flex h-8 items-center gap-2',
  button_previous:
    'inline-flex size-4 items-center justify-center rounded-sm text-gray-11 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12 focus-visible:ring-1 focus-visible:ring-gray-8',
  button_next:
    'inline-flex size-4 items-center justify-center rounded-sm text-gray-11 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12 focus-visible:ring-1 focus-visible:ring-gray-8',
  month_caption: 'flex h-8 w-full items-center px-1',
  caption_label: 'text-sm font-medium text-gray-12 select-none',
  weekdays: 'flex',
  weekday:
    'flex h-7 w-[41px] min-w-9 flex-1 items-center @[520px]:flex-none justify-center text-[13px] leading-5 font-normal text-gray-9 select-none',
  week: 'flex',
  day: 'flex h-9 w-[41px] min-w-9 flex-1 items-center @[520px]:flex-none justify-center p-0 text-center select-none',
  day_button:
    'size-8 min-w-0 rounded-lg p-0 text-sm font-normal text-inherit transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 data-quiet:focus-visible:border-transparent data-quiet:focus-visible:ring-0 data-[selected-single=true]:font-medium data-[selected-single=true]:text-on-accent data-[selected-single=true]:hover:bg-accent-9 data-[range-start=true]:rounded-lg data-[range-end=true]:rounded-lg data-[range-start=true]:font-medium data-[range-end=true]:font-medium data-[range-start=true]:hover:bg-accent-9 data-[range-end=true]:hover:bg-accent-9 data-[range-middle=true]:bg-transparent data-[range-middle=true]:hover:bg-accent-3',
  today: 'text-gray-12',
  outside: 'text-gray-8 aria-selected:text-gray-8',
  disabled: 'pointer-events-none text-gray-8 opacity-100',
  range_start: 'bg-linear-to-r from-transparent from-50% to-accent-2 to-50%',
  range_middle: 'bg-accent-2 first:rounded-l-lg last:rounded-r-lg',
  range_end: 'bg-linear-to-l from-transparent from-50% to-accent-2 to-50%',
};
const CALENDAR_CLASS =
  'bg-transparent p-0 text-gray-12 [--cell-size:--spacing(9)]';

function firstDayOfWeek(): WeekDay {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const firstDay = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay;
  if (firstDay !== undefined) return (firstDay % 7) as WeekDay;
  const region = locale.region ?? locale.maximize().region ?? '';
  if (SUNDAY_REGIONS.has(region)) return 0;
  if (SATURDAY_REGIONS.has(region)) return 6;
  return 1;
}

function formatTime(value: string): string {
  const [hours, minutes] = value.split(':').map(Number);
  return TIME_FORMATTER.format(new Date(2000, 0, 1, hours, minutes));
}

function resolveSwatches(presets?: string[]): string[] {
  const valid = (presets ?? [])
    .map(normalizeHex)
    .filter((hex): hex is string => hex !== null);
  const unique = Array.from(new Set(valid)).slice(0, MAX_SWATCHES);
  return unique.length > 0 ? unique : BOARD_SWATCHES;
}

function useFocusOnMount(selector?: string) {
  const done = useRef(false);
  return useCallback(
    (node: HTMLElement | null) => {
      if (!node || done.current) return;
      done.current = true;
      if (chatDom.composerFocused()) return;
      const target = selector
        ? node.querySelector<HTMLElement>(selector)
        : node;
      if (!target) return;
      target.dataset.quiet = '';
      const clear = () => {
        delete target.dataset.quiet;
      };
      target.addEventListener('keydown', clear, { once: true });
      target.addEventListener('blur', clear, { once: true });
      target.focus({ preventScroll: true });
      if (document.activeElement !== target) {
        requestAnimationFrame(() => {
          if (!chatDom.composerFocused()) target.focus({ preventScroll: true });
        });
      }
    },
    [selector],
  );
}

function StepSlot({
  slot,
  children,
}: {
  slot: HTMLElement | null;
  children: ReactNode;
}) {
  const isPresent = useIsPresent();
  if (!slot) return null;
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isPresent ? 1 : 0 }}
      transition={{
        duration: isPresent ? MOTION.base : MOTION.fast,
        ease: MOTION.easeOut,
      }}
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-3',
        !isPresent && 'pointer-events-none',
      )}
    >
      {children}
    </motion.div>,
    slot,
  );
}

function MultiChoiceInput({
  options,
  value,
  labelId,
  describedBy,
  onChange,
  onSubmit,
}: {
  options: RichOption[];
  value: string[];
  labelId: string;
  describedBy?: string;
  onChange: (next: string[]) => void;
  onSubmit: () => void;
}) {
  const initialFocusDone = useRef(false);

  function registerFirst(el: HTMLDivElement | null) {
    if (el && !initialFocusDone.current) {
      initialFocusDone.current = true;
      if (!chatDom.composerFocused()) {
        el.dataset.quiet = '';
        el.focus({ preventScroll: true });
      }
    }
  }

  function toggle(label: string) {
    onChange(
      value.includes(label)
        ? value.filter((l) => l !== label)
        : [...value, label],
    );
  }
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      className="flex flex-col gap-1"
    >
      {options.map((option, index) => (
        <ChoiceRow
          key={option.label}
          ref={index === 0 ? registerFirst : undefined}
          kind="check"
          selected={value.includes(option.label)}
          label={option.label}
          description={option.description}
          leading={
            option.piece || option.icon ? (
              <ChoiceLead piece={option.piece} icon={option.icon} />
            ) : undefined
          }
          tabIndex={0}
          onSelect={() => toggle(option.label)}
          onKeyDown={(e) => {
            delete e.currentTarget.dataset.quiet;
            if (e.key === ' ') {
              e.preventDefault();
              toggle(option.label);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
      ))}
    </div>
  );
}

function DateInput({
  mode,
  value,
  labelId,
  describedBy,
  onChange,
}: {
  mode: 'single' | 'range';
  value: unknown;
  labelId: string;
  describedBy?: string;
  onChange: (next: { display: string; value: unknown }) => void;
}) {
  const selected = value instanceof Date ? value : undefined;
  const range = isDateRange(value) ? value : undefined;
  const [month, setMonth] = useState<Date>(
    selected ?? range?.from ?? new Date(),
  );
  const pickRefs = useRef<(HTMLDivElement | null)[]>([]);
  const focusOnMount = useFocusOnMount('[data-day][tabindex="0"]');
  const today = startOfDay(new Date());
  const quickPicks = [
    { label: t('Today'), date: today },
    { label: t('Tomorrow'), date: addDays(today, 1) },
    { label: t('Next Monday'), date: nextMonday(today) },
  ];
  const selectedPick = quickPicks.findIndex(
    (quick) => selected !== undefined && isSameDay(selected, quick.date),
  );
  const tabStop = Math.max(selectedPick, 0);

  function pick(date: Date) {
    setMonth(date);
    onChange({ display: format(date, 'MMM d, yyyy'), value: date });
  }

  function movePick(from: number, delta: number) {
    const next = (from + delta + quickPicks.length) % quickPicks.length;
    pick(quickPicks[next].date);
    pickRefs.current[next]?.focus();
  }

  return (
    <div className="@container">
      <div
        ref={focusOnMount}
        role="group"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        className="flex flex-wrap gap-4"
      >
        {mode === 'single' ? (
          <Calendar
            mode="single"
            fixedWeeks
            month={month}
            onMonthChange={setMonth}
            weekStartsOn={firstDayOfWeek()}
            selected={selected}
            className={CALENDAR_CLASS}
            classNames={CALENDAR_CLASS_NAMES}
            onSelect={(date) =>
              onChange({
                display: date ? format(date, 'MMM d, yyyy') : '',
                value: date,
              })
            }
          />
        ) : (
          <Calendar
            mode="range"
            fixedWeeks
            month={month}
            onMonthChange={setMonth}
            weekStartsOn={firstDayOfWeek()}
            selected={range}
            className={CALENDAR_CLASS}
            classNames={CALENDAR_CLASS_NAMES}
            onSelect={(next) =>
              onChange({
                display: formatRange(next),
                value: next,
              })
            }
          />
        )}
        {mode === 'single' && (
          <div
            role="radiogroup"
            aria-labelledby={labelId}
            className="flex min-w-48 flex-1 flex-col gap-1 pb-10"
          >
            {quickPicks.map((quick, index) => {
              const isSelected = index === selectedPick;
              return (
                <ChoiceRow
                  key={quick.label}
                  ref={(el) => {
                    pickRefs.current[index] = el;
                  }}
                  kind="plain"
                  selected={isSelected}
                  label={quick.label}
                  trailing={
                    isSelected
                      ? SHORT_DATE_FORMATTER.format(quick.date)
                      : undefined
                  }
                  tabIndex={index === tabStop ? 0 : -1}
                  onSelect={() => pick(quick.date)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      movePick(index, 1);
                    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      movePick(index, -1);
                    } else if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      pick(quick.date);
                    }
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function TimeInput({
  value,
  fieldId,
  labelId,
  describedBy,
  draft,
  slot,
  onDraftChange,
  onChange,
  onSubmit,
}: {
  value: string;
  fieldId: string;
  labelId: string;
  describedBy?: string;
  draft: string | undefined;
  slot: HTMLElement | null;
  onDraftChange: (next: string | undefined) => void;
  onChange: (next: { display: string; value: unknown }) => void;
  onSubmit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const centerRef = useCallback((el: HTMLElement | null) => {
    el?.scrollIntoView({ block: 'center' });
  }, []);
  const workdayRef = useCallback((el: HTMLElement | null) => {
    el?.scrollIntoView({ block: 'start' });
  }, []);
  const nearestRef = useCallback((el: HTMLElement | null) => {
    el?.scrollIntoView({ block: 'nearest' });
  }, []);
  const focusOnMount = useFocusOnMount();
  const filled = value !== '';
  const text = draft ?? (filled ? formatTime(value) : '');
  const invalid =
    draft !== undefined && draft.trim() !== '' && !parseTime(draft);
  const listId = `${fieldId}-times`;
  const selectedIndex = TIME_SLOTS.indexOf(value);

  function optionId(index: number): string {
    return `${fieldId}-time-${index}`;
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setActive(null);
  }

  function choose(slotValue: string) {
    onDraftChange(undefined);
    changeOpen(false);
    onChange({ display: slotValue, value: slotValue });
    inputRef.current?.focus();
  }

  function handleType(next: string) {
    onDraftChange(next);
    setOpen(true);
    setActive(null);
    const parsed = parseTime(next);
    onChange({ display: parsed ?? '', value: parsed ?? '' });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const count = TIME_SLOTS.length;
      const base = open ? active ?? selectedIndex : -1;
      const next =
        base >= 0
          ? (base + delta + count) % count
          : delta > 0
          ? Math.max(selectedIndex, 0)
          : selectedIndex >= 0
          ? selectedIndex
          : count - 1;
      setOpen(true);
      setActive(next);
    } else if (e.key === 'Escape' && chatDom.escapeFree(e.nativeEvent)) {
      chatDom.claimEscape(e.nativeEvent);
      if (describedBy) document.getElementById(describedBy)?.focus();
    } else if (e.key === 'Enter') {
      if (open && active !== null) {
        e.preventDefault();
        choose(TIME_SLOTS[active]);
        return;
      }
      const parsed = draft === undefined ? value : parseTime(draft);
      if (!parsed) return;
      e.preventDefault();
      onDraftChange(undefined);
      changeOpen(false);
      onSubmit();
    }
  }

  return (
    <StepSlot slot={slot}>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverAnchor asChild>
          <div
            ref={anchorRef}
            onClick={() => setOpen(true)}
            className={cn(
              'flex h-11 w-[200px] cursor-text items-center gap-2 rounded-lg border px-3 transition-colors duration-(--dur-micro) ease-[ease] focus-within:ring-1 focus-within:ring-gray-8',
              filled ? 'border-accent-5 bg-accent-2' : 'border-gray-6',
              invalid && 'border-danger-9',
            )}
          >
            <Clock aria-hidden className="size-4 shrink-0 text-accent-11" />
            <Input
              ref={(el) => {
                inputRef.current = el;
                focusOnMount(el);
              }}
              id={fieldId}
              role="combobox"
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              aria-expanded={open}
              aria-haspopup="listbox"
              aria-autocomplete="list"
              aria-controls={open ? listId : undefined}
              aria-activedescendant={
                open && active !== null ? optionId(active) : undefined
              }
              aria-invalid={invalid}
              autoComplete="off"
              value={text}
              placeholder={t('Pick a time')}
              onChange={(e) => handleType(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => {
                if (draft !== undefined && parseTime(draft)) {
                  onDraftChange(undefined);
                }
              }}
              className="h-5 flex-1 border-0 bg-transparent p-0 text-sm text-gray-12 shadow-none placeholder:text-gray-9 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label={t('Show times')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                changeOpen(!open);
                inputRef.current?.focus();
              }}
              className="shrink-0 text-gray-9"
            >
              <ChevronDown aria-hidden className="size-4" />
            </button>
          </div>
        </PopoverAnchor>
        <PopoverContent
          id={listId}
          side="bottom"
          align="start"
          sideOffset={8}
          role="listbox"
          aria-labelledby={labelId}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            chatDom.claimEscape(e);
            changeOpen(false);
          }}
          onInteractOutside={(e) => {
            if (
              e.target instanceof Node &&
              anchorRef.current?.contains(e.target)
            ) {
              e.preventDefault();
            }
          }}
          className="max-h-60 w-[200px] overflow-y-auto rounded-lg p-1 motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none"
        >
          {TIME_SLOTS.map((slotValue, index) => {
            const isSelected = slotValue === value;
            const isActive = index === active;
            return (
              <button
                key={slotValue}
                id={optionId(index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                ref={
                  isActive
                    ? nearestRef
                    : isSelected && active === null
                    ? centerRef
                    : !filled && active === null && slotValue === WORKDAY_START
                    ? workdayRef
                    : undefined
                }
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(slotValue)}
                className={cn(
                  'flex h-9 w-full items-center rounded-md px-2 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
                  isSelected && 'bg-accent-2 hover:bg-accent-2',
                  isActive && 'ring-1 ring-gray-8',
                )}
              >
                {formatTime(slotValue)}
              </button>
            );
          })}
        </PopoverContent>
      </Popover>
    </StepSlot>
  );
}

function SliderInput({
  min,
  max,
  step,
  unit,
  value,
  labelId,
  describedBy,
  slot,
  onChange,
}: {
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  labelId: string;
  describedBy?: string;
  slot: HTMLElement | null;
  onChange: (next: number) => void;
}) {
  const focusOnMount = useFocusOnMount('[role="slider"]');
  return (
    <>
      <div ref={focusOnMount} className="flex flex-col gap-2">
        <Slider
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-valuetext={formatSliderDisplay(value, unit)}
          min={min}
          max={max}
          step={step ?? 1}
          value={[value]}
          onValueChange={(v) => onChange(v[0])}
          className="h-5 [&_[data-slot=slider-thumb]]:border-2 [&_[data-slot=slider-thumb][data-quiet]]:ring-0 [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:rounded-xs [&_[data-slot=slider-track]]:bg-gray-6"
        />
        <div className="flex justify-between text-[13px] leading-5 tabular-nums text-gray-9">
          <span>{min}</span>
          <span>{max}</span>
        </div>
      </div>
      <StepSlot slot={slot}>
        <div className="flex items-baseline gap-1.5">
          <span className="text-xl leading-7 font-semibold tabular-nums text-gray-12">
            {value}
          </span>
          {unit ? <span className="text-sm text-gray-11">{unit}</span> : null}
        </div>
      </StepSlot>
    </>
  );
}

function ColorInput({
  value,
  swatches,
  labelId,
  describedBy,
  draft,
  slot,
  onDraftChange,
  onChange,
  onSubmit,
}: {
  value: string;
  swatches: string[];
  labelId: string;
  describedBy?: string;
  draft: string | undefined;
  slot: HTMLElement | null;
  onDraftChange: (next: string | undefined) => void;
  onChange: (next: { display: string; value: unknown }) => void;
  onSubmit: () => void;
}) {
  const text = draft ?? value;
  const normalized = normalizeHex(text);
  const invalid = text.trim() !== '' && normalized === null;
  const tabStop = swatches.find((hex) => hex === normalized) ?? swatches[0];
  const groupRef = useRef<HTMLDivElement | null>(null);
  const focusOnMount = useFocusOnMount('[role="radio"][tabindex="0"]');

  function pickSwatch(hex: string) {
    onDraftChange(undefined);
    onChange({ display: hex, value: hex });
  }

  function handleType(next: string) {
    onDraftChange(next);
    const hex = normalizeHex(next);
    onChange({ display: hex ?? '', value: hex ?? '' });
  }

  function handleSwatchKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const delta =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0;
    if (delta === 0) return;
    e.preventDefault();
    const buttons = Array.from(
      e.currentTarget.parentElement?.querySelectorAll('button') ?? [],
    );
    const next =
      buttons[
        (buttons.indexOf(e.currentTarget) + delta + buttons.length) %
          buttons.length
      ];
    next?.focus();
    next?.click();
  }

  return (
    <>
      <StepSlot slot={slot}>
        <div
          ref={(el) => {
            groupRef.current = el;
            focusOnMount(el);
          }}
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          className="flex flex-wrap gap-2"
        >
          {swatches.map((hex) => {
            const selected = hex === normalized;
            return (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={swatchName(hex)}
                tabIndex={hex === tabStop ? 0 : -1}
                onClick={() => pickSwatch(hex)}
                onKeyDown={handleSwatchKeyDown}
                className={cn(
                  'flex size-11 items-center justify-center rounded-lg border border-gray-6 outline-none transition-colors duration-(--dur-micro) ease-[ease] focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0',
                  selected && 'border-2 border-accent-9',
                )}
              >
                <span
                  aria-hidden
                  className="size-8 rounded-md"
                  style={{ backgroundColor: hex }}
                />
              </button>
            );
          })}
        </div>
        <div
          className={cn(
            'flex h-11 w-[136px] items-center gap-2 rounded-lg border px-3 transition-colors duration-(--dur-micro) ease-[ease] focus-within:ring-1 focus-within:ring-gray-8',
            invalid ? 'border-danger-9' : 'border-gray-6',
          )}
        >
          <span
            aria-hidden
            className="size-4 shrink-0 rounded-sm border border-gray-6"
            style={{ backgroundColor: normalized ?? 'transparent' }}
          />
          <Input
            value={text}
            maxLength={7}
            aria-label={t('Hex colour')}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => handleType(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') {
                chatDom.claimEscape(e.nativeEvent);
                groupRef.current
                  ?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')
                  ?.focus();
              } else if (e.key === 'Enter' && normalized) {
                e.preventDefault();
                onSubmit();
              }
            }}
            onBlur={() => {
              if (normalized) onDraftChange(undefined);
            }}
            className="h-5 flex-1 border-0 bg-transparent p-0 font-mono text-[13px] md:text-[13px] leading-5 text-gray-12 uppercase shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
          />
        </div>
      </StepSlot>
    </>
  );
}

function swatchName(hex: string): string {
  const names: Record<string, string> = {
    '#6E41E2': t('Purple'),
    '#16A34A': t('Green'),
    '#F97316': t('Orange'),
    '#DC2626': t('Red'),
    '#2563EB': t('Blue'),
  };
  return names[hex.toUpperCase()] ?? hex;
}

function formatSliderDisplay(value: number, unit?: string): string {
  return unit ? `${value} ${unit}` : `${value}`;
}

function isDateRange(value: unknown): value is DateRange {
  return !!value && typeof value === 'object' && 'from' in value;
}

function formatRange(range: DateRange | undefined): string {
  if (!range?.from) return '';
  if (!range.to) return format(range.from, 'MMM d, yyyy');
  return `${format(range.from, 'MMM d')} – ${format(range.to, 'MMM d, yyyy')}`;
}
