import { t } from 'i18next';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function TimeSelect({
  date,
  fallbackDate,
  disabled,
  onChange,
}: TimeSelectProps) {
  const hours = date?.getHours();
  const period =
    hours === undefined ? undefined : hours >= 12 ? DayPeriod.PM : DayPeriod.AM;
  const hour12 = hours === undefined ? undefined : hours % 12 || 12;

  const changeTime = ({
    nextHour12 = hour12 ?? 12,
    nextPeriod = period ?? DayPeriod.AM,
    nextMinute = date?.getMinutes() ?? 0,
  }: {
    nextHour12?: number;
    nextPeriod?: DayPeriod;
    nextMinute?: number;
  }) => {
    const next = new Date(date ?? fallbackDate);
    next.setHours(
      (nextHour12 % 12) + (nextPeriod === DayPeriod.PM ? 12 : 0),
      nextMinute,
    );
    onChange(next);
  };

  return (
    <div className="flex items-center justify-center gap-1.5">
      <Select
        disabled={disabled}
        value={hour12 === undefined ? '' : String(hour12)}
        onValueChange={(value) => changeTime({ nextHour12: Number(value) })}
      >
        <SelectTrigger size="sm" className="w-18">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent className="max-h-60">
          {HOURS.map((hour) => (
            <SelectItem key={hour} value={String(hour)}>
              {padTwoDigits(hour)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-sm text-gray-11">:</span>
      <Select
        disabled={disabled}
        value={date === undefined ? '' : String(date.getMinutes())}
        onValueChange={(value) => changeTime({ nextMinute: Number(value) })}
      >
        <SelectTrigger size="sm" className="w-18">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent className="max-h-60">
          {MINUTES.map((minute) => (
            <SelectItem key={minute} value={String(minute)}>
              {padTwoDigits(minute)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        disabled={disabled}
        value={period ?? ''}
        onValueChange={(value) =>
          changeTime({
            nextPeriod: value === DayPeriod.PM ? DayPeriod.PM : DayPeriod.AM,
          })
        }
      >
        <SelectTrigger size="sm" className="w-18">
          <SelectValue placeholder="--" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={DayPeriod.AM}>{t('AM')}</SelectItem>
          <SelectItem value={DayPeriod.PM}>{t('PM')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = Array.from({ length: 60 }, (_, index) => index);

enum DayPeriod {
  AM = 'AM',
  PM = 'PM',
}

type TimeSelectProps = {
  date: Date | undefined;
  fallbackDate: Date;
  disabled?: boolean;
  onChange: (date: Date) => void;
};
