import { format, subDays, addDays, startOfDay, endOfDay } from 'date-fns';
import { t } from 'i18next';
import { Calendar as CalendarIcon, Clock } from 'lucide-react';
import * as React from 'react';
import { DateRange } from 'react-day-picker';

import { TimePicker } from '@/components/custom/time-picker';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

export type PresetKey =
  | 'today'
  | '7days'
  | '14days'
  | '30days'
  | '90days'
  | '7'
  | '14'
  | '30'
  | '90';

type DateTimePickerWithRangeProps = {
  onChange: (date: DateRange | undefined) => void;
  className?: string;
  from?: string;
  to?: string;
  maxDate?: Date;
  minDate?: Date;
  presetType: 'past' | 'future';
  defaultSelectedRange?: PresetKey;
};

const applyTimeToDate = (timeDate: Date, targetDate: Date): Date => {
  const d = new Date(targetDate);
  d.setHours(
    timeDate.getHours(),
    timeDate.getMinutes(),
    timeDate.getSeconds(),
    timeDate.getMilliseconds(),
  );
  return d;
};

const getDayBoundaries = () => {
  const now = new Date();
  return {
    from: startOfDay(now),
    to: endOfDay(now),
  };
};

const PRESETS: Record<PresetKey, () => { from: Date; to: Date }> = {
  today: () => ({ from: startOfDay(new Date()), to: new Date() }),
  '7days': () => ({ from: subDays(new Date(), 7), to: new Date() }),
  '14days': () => ({ from: subDays(new Date(), 14), to: new Date() }),
  '30days': () => ({ from: subDays(new Date(), 30), to: new Date() }),
  '90days': () => ({ from: subDays(new Date(), 90), to: new Date() }),
  '7': () => ({ from: new Date(), to: addDays(new Date(), 7) }),
  '14': () => ({ from: new Date(), to: addDays(new Date(), 14) }),
  '30': () => ({ from: new Date(), to: addDays(new Date(), 30) }),
  '90': () => ({ from: new Date(), to: addDays(new Date(), 90) }),
};

const getPresetLabel = (value: string) => {
  const labels: Record<string, string> = {
    today: t('Today'),
    '7days': t('Last 7 days'),
    '14days': t('Last 14 days'),
    '30days': t('Last 30 days'),
    '90days': t('Last 90 days'),
    '7': t('Next 7 days'),
    '14': t('Next 14 days'),
    '30': t('Next 30 days'),
    '90': t('Next 90 days'),
  };
  return labels[value] || '';
};

const detectPreset = (
  from?: Date,
  to?: Date,
  presetType?: 'past' | 'future',
): string | null => {
  if (!from || !to) return null;

  const candidates: PresetKey[] =
    presetType === 'past'
      ? ['today', '7days', '14days', '30days', '90days']
      : ['7', '14', '30', '90'];

  for (const key of candidates) {
    const { from: pf, to: pt } = PRESETS[key]();
    if (
      startOfDay(pf).getTime() === startOfDay(from).getTime() &&
      endOfDay(pt).getTime() === endOfDay(to).getTime()
    ) {
      return key;
    }
  }

  return null;
};

export const getDefaultRange = (presetKey: PresetKey) => {
  const preset = PRESETS[presetKey]();
  preset.from!.setHours(0, 0, 0, 0);
  preset.to!.setHours(23, 59, 59, 999);
  return preset;
};

const getInitialDateAndPreset = (
  fromProp?: string,
  toProp?: string,
  presetType: 'past' | 'future' = 'past',
  defaultPresetKey?: PresetKey,
): { initialDate: DateRange | undefined; initialPreset: string | null } => {
  let initialDate: DateRange | undefined;
  let initialPreset: string | null = null;

  if (fromProp && toProp) {
    initialDate = {
      from: new Date(fromProp),
      to: new Date(toProp),
    };
    initialPreset = detectPreset(initialDate.from, initialDate.to, presetType);
  } else if (defaultPresetKey) {
    initialDate = getDefaultRange(defaultPresetKey);
    initialPreset = defaultPresetKey;
  }

  return { initialDate, initialPreset };
};

export function DateTimePickerWithRange({
  className,
  onChange,
  from,
  to,
  maxDate = new Date(),
  minDate,
  presetType = 'past',
  defaultSelectedRange,
}: DateTimePickerWithRangeProps) {
  const { initialDate, initialPreset } = React.useMemo(() => {
    return getInitialDateAndPreset(from, to, presetType, defaultSelectedRange);
  }, [from, to, presetType, defaultSelectedRange]);

  const [date, setDate] = React.useState<DateRange | undefined>(initialDate);
  const [timeDate, setTimeDate] = React.useState<DateRange>({
    from: initialDate?.from,
    to: initialDate?.to,
  });
  const [selectedPreset, setSelectedPreset] = React.useState<string | null>(
    initialPreset,
  );

  const isMobile = useIsMobile();
  const isDefaultApplied = React.useRef(!!initialPreset && !from && !to);

  React.useEffect(() => {
    if (isDefaultApplied.current && date) {
      onChange(date);
      isDefaultApplied.current = false;
    }
  }, [date, onChange]);

  React.useEffect(() => {
    if (from && to) {
      const newDate: DateRange = { from: new Date(from), to: new Date(to) };
      setDate(newDate);
      setTimeDate({ from: newDate.from, to: newDate.to });
      const preset = detectPreset(newDate.from, newDate.to, presetType);
      setSelectedPreset(preset);
    } else if (!from && !to) {
      setDate(initialDate);
      setTimeDate({ from: initialDate?.from, to: initialDate?.to });
      setSelectedPreset(initialPreset);
    }
  }, [from, to, presetType, initialDate, initialPreset]);

  const handleSelect = (selectedDate: DateRange | undefined) => {
    setSelectedPreset(null);
    if (!selectedDate) {
      setDate(undefined);
      onChange(undefined);
      return;
    }

    const newDate = {
      from: selectedDate.from
        ? applyTimeToDate(
            timeDate.from || getDayBoundaries().from,
            selectedDate.from,
          )
        : undefined,
      to: selectedDate.to
        ? applyTimeToDate(timeDate.to || getDayBoundaries().to, selectedDate.to)
        : undefined,
    };
    setDate(newDate);
    onChange(newDate);
  };

  const handlePresetChange = (value: string) => {
    const newRange = PRESETS[value as PresetKey]();
    newRange.from!.setHours(0, 0, 0, 0);
    newRange.to!.setHours(23, 59, 59, 999);

    setDate(newRange);
    setTimeDate({ from: newRange.from, to: newRange.to });
    setSelectedPreset(value);
    onChange(newRange);
  };

  return (
    <div className={cn('grid shrink-0 gap-2', className)}>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="min-w-[90px] justify-start gap-2 text-left whitespace-nowrap"
          >
            <CalendarIcon />
            {selectedPreset ? (
              <span>{getPresetLabel(selectedPreset)}</span>
            ) : date?.from ? (
              date.to ? (
                <div className="flex gap-2 items-center">
                  <div>{format(date.from, 'LLL dd, y, hh:mm a')}</div>
                  <div>{t('to')}</div>
                  <div>{format(date.to, 'LLL dd, y, hh:mm a')}</div>
                </div>
              ) : (
                format(date.from, 'LLL dd, y, hh:mm a')
              )
            ) : (
              <span>{t('Pick a date range')}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="flex max-h-(--radix-popover-content-available-height) w-auto max-w-[calc(100vw-16px)] flex-col p-0"
          align="start"
          collisionPadding={8}
        >
          <div className="min-h-0 overflow-y-auto p-2">
            <div className="flex space-x-2 mb-2">
              <Select
                onValueChange={handlePresetChange}
                value={selectedPreset || undefined}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('Select preset')} />
                </SelectTrigger>
                <SelectContent>
                  {presetType === 'past' ? (
                    <>
                      <SelectItem value="today">{t('Today')}</SelectItem>
                      <SelectItem value="7days">{t('Last 7 days')}</SelectItem>
                      <SelectItem value="14days">
                        {t('Last 14 days')}
                      </SelectItem>
                      <SelectItem value="30days">
                        {t('Last 30 days')}
                      </SelectItem>
                      <SelectItem value="90days">
                        {t('Last 90 days')}
                      </SelectItem>
                    </>
                  ) : (
                    <>
                      <SelectItem value="7">{t('Next 7 days')}</SelectItem>
                      <SelectItem value="14">{t('Next 14 days')}</SelectItem>
                      <SelectItem value="30">{t('Next 30 days')}</SelectItem>
                      <SelectItem value="90">{t('Next 90 days')}</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            <Calendar
              initialFocus
              mode="range"
              defaultMonth={date?.from}
              selected={date}
              onSelect={handleSelect}
              numberOfMonths={isMobile ? 1 : 2}
              weekStartsOn={1}
              toDate={maxDate}
              fromDate={minDate}
            />

            <Separator className="mb-4" />

            <div className="flex gap-1.5 px-2 items-center text-sm mb-3">
              <Clock className="w-4 h-4 text-gray-11" />
              {t('Time range')}
            </div>

            <div className="flex flex-wrap gap-3 items-center px-2 mb-2">
              <TimePicker
                date={timeDate.from}
                name="from"
                setDate={(fromTime) => {
                  const fromWithTime = applyTimeToDate(
                    fromTime,
                    date?.from ?? new Date(),
                  );
                  const updated = { from: fromWithTime, to: date?.to };
                  setDate(updated);
                  setTimeDate({ ...timeDate, from: fromTime });
                  setSelectedPreset(null);
                  onChange(updated);
                }}
              />
              {t('to')}
              <TimePicker
                date={timeDate.to}
                name="to"
                setDate={(toTime) => {
                  const toWithTime = applyTimeToDate(
                    toTime,
                    date?.to ?? date?.from ?? new Date(),
                  );
                  const updated = { from: date?.from, to: toWithTime };
                  setDate(updated);
                  setTimeDate({ ...timeDate, to: toTime });
                  setSelectedPreset(null);
                  onChange(updated);
                }}
              />
            </div>
          </div>
          <div className="flex shrink-0 justify-center border-t border-gray-6 p-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-accent-11 hover:text-accent-11! w-full"
              onClick={() => {
                setDate(undefined);
                setTimeDate({ from: undefined, to: undefined });
                setSelectedPreset(null);
                onChange(undefined);
              }}
            >
              {t('Clear')}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
