import { isNil, tryCatchSync } from '@activepieces/core-utils';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
dayjs.extend(duration);
import i18next, { t } from 'i18next';

const emailRegex =
  /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

export const formatUtils = {
  emailRegex,
  convertEnumToHumanReadable(str: string) {
    const words = str.split(/[_.]/);
    return words
      .map(
        (word) =>
          word.charAt(0).toUpperCase() + word.slice(1).toLocaleLowerCase(),
      )
      .join(' ');
  },
  convertEnumToReadable(value: string): string {
    return (
      value.charAt(0).toUpperCase() +
      value.slice(1).toLowerCase().replace(/_/g, ' ')
    );
  },
  formatNumber(number: number) {
    return new Intl.NumberFormat(i18next.language).format(number);
  },
  formatNumberCompact(number: number) {
    return new Intl.NumberFormat(i18next.language, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(number);
  },
  formatDateOnlyOrFail(date: Date, fallback: string) {
    try {
      return this.formatDateOnly(date);
    } catch (error) {
      return fallback;
    }
  },
  formatDateOnly(date: Date) {
    return getDateFormatter(DATE_ONLY_OPTIONS).format(date);
  },
  parseDateOnly(text: string): Date | null {
    return parseDateOnlyText(text);
  },
  formatTimeOnly(date: Date) {
    return getDateFormatter(TIME_ONLY_OPTIONS).format(date);
  },
  parseTime(text: string): string | null {
    return parseTimeText(text);
  },
  toAsciiDigits(text: string): string {
    return toAsciiDigits(text);
  },
  formatDateTime(date: Date) {
    return getDateFormatter({
      month: 'numeric',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    }).format(date);
  },
  formatDateWithTime(date: Date, hideCurrentYear: boolean) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const isToday = inputDate.isSame(now, 'day');
    const isYesterday = inputDate.isSame(now.subtract(1, 'day'), 'day');
    const isSameYear = inputDate.isSame(now, 'year');

    const timeFormat = getDateFormatter({
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    });

    if (isToday) {
      return `${t('Today')}, ${timeFormat.format(date)}`;
    } else if (isYesterday) {
      return `${t('Yesterday')}, ${timeFormat.format(date)}`;
    }

    if (isSameYear && !hideCurrentYear) {
      return getDateFormatter({
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: true,
      }).format(date);
    }

    return getDateFormatter({
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    }).format(date);
  },
  formatDate(date: Date) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const isToday = inputDate.isSame(now, 'day');
    const isYesterday = inputDate.isSame(now.subtract(1, 'day'), 'day');
    const isSameYear = inputDate.isSame(now, 'year');

    if (isToday) {
      const diffInSeconds = now.diff(inputDate, 'second');
      const diffInMinutes = now.diff(inputDate, 'minute');
      const diffInHours = now.diff(inputDate, 'hour');
      if (diffInSeconds < 60) {
        return t('Just now');
      }
      if (diffInMinutes < 60) {
        return diffInMinutes === 1
          ? t('1 min ago')
          : t('{count} mins ago', { count: diffInMinutes });
      }
      return diffInHours === 1
        ? t('1 hour ago')
        : t('{count} hours ago', { count: diffInHours });
    }

    if (isYesterday) {
      return t('Yesterday');
    }

    if (isSameYear) {
      return getDateFormatter({
        month: 'short',
        day: 'numeric',
      }).format(date);
    }

    return getDateFormatter({
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  },
  formatToHoursAndMinutes(seconds: number) {
    const d = dayjs.duration(Math.round(seconds), 'seconds');
    const h = Math.floor(d.asHours());
    const m = d.minutes();
    const s = d.seconds();

    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    if (m > 0 && s > 0) return `${m}m ${s}s`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  },
  formatDateToAgo(date: Date) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const diffInSeconds = now.diff(inputDate, 'second');
    const diffInMinutes = now.diff(inputDate, 'minute');
    const diffInHours = now.diff(inputDate, 'hour');
    const diffInDays = now.diff(inputDate, 'day');

    if (diffInSeconds < 60) {
      return `${diffInSeconds}s ago`;
    }
    if (diffInMinutes < 60) {
      return `${diffInMinutes}m ago`;
    }
    if (diffInHours < 24) {
      return `${diffInHours}h ago`;
    }
    if (diffInDays < 30) {
      return `${diffInDays}d ago`;
    }
    return inputDate.format('MMM D, YYYY');
  },
  formatDuration(durationMs: number | undefined, short?: boolean): string {
    if (durationMs === undefined) {
      return '-';
    }
    if (durationMs < 1000) {
      const durationMsFormatted = Math.floor(durationMs);
      return short
        ? `${durationMsFormatted} ms`
        : `${durationMsFormatted} milliseconds`;
    }
    const seconds = Math.floor(durationMs / 1000);
    const minutes = Math.floor(seconds / 60);

    if (seconds < 60) {
      return short ? `${seconds} s` : `${seconds} seconds`;
    }

    if (minutes > 0) {
      const remainingSeconds = seconds % 60;
      return short
        ? `${minutes} min ${
            remainingSeconds > 0 ? `${remainingSeconds} s` : ''
          }`
        : `${minutes} minutes${
            remainingSeconds > 0 ? ` ${remainingSeconds} seconds` : ''
          }`;
    }
    return short ? `${seconds} s` : `${seconds} seconds`;
  },
  formatStorageSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    if (bytes < 1024 * 1024 * 1024) {
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  },
  urlIsPubliclyReachable(url: string): boolean {
    const { data: parsed } = tryCatchSync(() => new URL(url));
    if (isNil(parsed) || parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
      return false;
    }
    if (hostname.includes(':')) {
      return !/^(::1$|f[cd]|fe[89ab])/.test(hostname);
    }
    return !isPrivateIpv4(hostname);
  },
};

function isPrivateIpv4(hostname: string): boolean {
  const octets = hostname.split('.').map(Number);
  const isIpv4 =
    octets.length === 4 &&
    octets.every(
      (octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255,
    );
  if (!isIpv4) {
    return false;
  }
  const [first, second] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function parseDateOnlyText(text: string): Date | null {
  const asciiText = toAsciiDigits(text);
  const numbers = asciiText.match(/\d+/g);
  if (/\p{L}/u.test(asciiText) || numbers === null || numbers.length !== 3) {
    return null;
  }
  const order =
    numbers[0]?.length === 4 ? YEAR_MONTH_DAY_ORDER : getDateOnlyPartOrder();
  const readPart = (type: DatePartType) => numbers[order.indexOf(type)] ?? '';
  const year = toFullYear(readPart('year'));
  const month = Number(readPart('month'));
  const day = Number(readPart('day'));
  const date = new Date(year, month - 1, day);
  const isSameDay =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  return isSameDay ? date : null;
}

function toFullYear(yearText: string): number {
  const year = Number(yearText);
  if (yearText.length === 4) return year;
  if (yearText.length > 2) return Number.NaN;
  return year < TWO_DIGIT_YEAR_PIVOT ? 2000 + year : 1900 + year;
}

function getDateOnlyPartOrder(): DatePartType[] {
  return getDateFormatter(DATE_ONLY_OPTIONS)
    .formatToParts(DATE_ORDER_SAMPLE)
    .map((part) => part.type)
    .filter(isDatePartType);
}

function isDatePartType(type: string): type is DatePartType {
  return type === 'year' || type === 'month' || type === 'day';
}

function parseTimeText(text: string): string | null {
  const match =
    /^(?:([^\d\s][^\d]*?)\s*)?(\d{1,2})(?:[:.]?(\d{2}))?\s*([^\d\s].*)?$/.exec(
      toAsciiDigits(text.trim()),
    );
  if (!match) return null;
  const [, prefix, hourText, minuteText, trailing] = match;
  if (prefix !== undefined && trailing !== undefined) return null;
  const suffix = prefix ?? trailing;
  const hours = Number(hourText);
  const minutes = Number(minuteText ?? 0);
  if (minutes > 59) return null;
  let resolved = hours;
  if (suffix !== undefined) {
    const period = getDayPeriod(suffix);
    if (period === null || hours < 1 || hours > 12) return null;
    resolved = (hours % 12) + (period === 'pm' ? 12 : 0);
  } else if (hours > 23) {
    return null;
  }
  return `${String(resolved).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0',
  )}`;
}

function getDayPeriod(text: string): DayPeriod | null {
  const key = toDayPeriodKey(text);
  if (key === 'am' || key === 'pm') return key;
  return (
    [undefined, i18next.language]
      .map((locale) => getDayPeriodsByKey(locale).get(key))
      .find((period) => period !== undefined) ?? null
  );
}

function getDayPeriodsByKey(locale: string | undefined) {
  const cacheKey = locale ?? '';
  const cached = dayPeriodsByLocale.get(cacheKey);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    hour12: true,
  });
  const periods = new Map<string, DayPeriod>();
  for (const hour of [9, 21, ...HOURS_OF_DAY]) {
    const period = formatter
      .formatToParts(new Date(2000, 0, 1, hour))
      .find((part) => part.type === 'dayPeriod')?.value;
    const key = period === undefined ? undefined : toDayPeriodKey(period);
    if (key !== undefined && !periods.has(key)) {
      periods.set(key, hour < 12 ? 'am' : 'pm');
    }
  }
  dayPeriodsByLocale.set(cacheKey, periods);
  return periods;
}

function toDayPeriodKey(text: string): string {
  return text.toLowerCase().replace(/[\s.]/g, '');
}

function toAsciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (char) => {
    let start = char.codePointAt(0) ?? 0;
    while (/^\p{Nd}$/u.test(String.fromCodePoint(start - 1))) start -= 1;
    return String(((char.codePointAt(0) ?? 0) - start) % 10);
  });
}

function getDateFormatter(options: Intl.DateTimeFormatOptions) {
  const language = i18next.language;
  const key = `${language}|${JSON.stringify(options)}`;
  const cached = dateFormatterByKey.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(language, options);
  dateFormatterByKey.set(key, formatter);
  return formatter;
}

const dateFormatterByKey = new Map<string, Intl.DateTimeFormat>();
const dayPeriodsByLocale = new Map<string, Map<string, DayPeriod>>();

const DATE_ONLY_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'numeric',
  day: 'numeric',
  year: 'numeric',
};
const TIME_ONLY_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: 'numeric',
  hour12: true,
};
const DATE_ORDER_SAMPLE = new Date(2000, 11, 31);
const TWO_DIGIT_YEAR_PIVOT = 50;
const YEAR_MONTH_DAY_ORDER: DatePartType[] = ['year', 'month', 'day'];
const HOURS_OF_DAY = Array.from({ length: 24 }, (_, hour) => hour);

type DatePartType = 'year' | 'month' | 'day';
type DayPeriod = 'am' | 'pm';
