import dayjs from 'dayjs';
import i18next from 'i18next';

import type { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { formatUtils } from '@/lib/format-utils';

function stringifyUnknown(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}

function getTextCellValue(value: unknown): string {
  return stringifyUnknown(value);
}

function getNumberCellValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function formatNumberForDisplay(value: number): string {
  return formatNumber({ value, useGrouping: true });
}

function formatNumberForEditing(value: number | null): string {
  return value === null
    ? ''
    : formatNumber({ value, useGrouping: false })
        .replace(BIDI_MARKS, '')
        .replaceAll(getNumberSeparators().exponentSeparator, 'E');
}

function formatNumber({
  value,
  useGrouping,
}: {
  value: number;
  useGrouping: boolean;
}): string {
  return getNumberFormatter({
    language: i18next.language,
    fractionDigits: getFractionDigitCount(value),
    useGrouping,
  }).format(value);
}

function getFractionDigitCount(value: number): number {
  const [mantissa = '', exponent = '0'] = String(Math.abs(value)).split('e');
  const mantissaFractionDigits = mantissa.split('.')[1]?.length ?? 0;
  return Math.max(mantissaFractionDigits - Number(exponent), 0);
}

function getNumberFormatter({
  language,
  fractionDigits,
  useGrouping,
}: {
  language: string | undefined;
  fractionDigits: number;
  useGrouping: boolean;
}): Intl.NumberFormat {
  const isScientific = fractionDigits > MAX_FRACTION_DIGITS;
  const maximumFractionDigits = Math.min(fractionDigits, MAX_FRACTION_DIGITS);
  const key = `${language}|${maximumFractionDigits}|${isScientific}|${useGrouping}`;
  const cached = numberFormatterByKey.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.NumberFormat(language, {
    maximumFractionDigits,
    useGrouping,
    ...(isScientific ? { notation: 'scientific' } : {}),
  });
  numberFormatterByKey.set(key, formatter);
  return formatter;
}

const numberFormatterByKey = new Map<string, Intl.NumberFormat>();
const MAX_FRACTION_DIGITS = 20;

function getDateCellValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDateToString(value);
  }
  return '';
}

function getOptionCellValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function getEmptyCellValue(meta: DataGridColumnMeta | undefined): unknown {
  const variant = meta?.variant;
  if (
    variant === 'number' ||
    variant === 'date' ||
    variant === 'datetime' ||
    variant === 'select'
  ) {
    return null;
  }
  return '';
}

function parseLocalDate(dateStr: unknown): Date | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return dateStr;
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/.exec(dateStr);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatDateToString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateTime(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (typeof value !== 'string' || value === '') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function formatDateTimeForDisplay(value: unknown): string {
  const date = parseDateTime(value);
  if (!date) return typeof value === 'string' ? value : '';
  return formatUtils.formatDateTime(date);
}

function formatDateForDisplay(dateStr: unknown): string {
  const date = parseLocalDate(dateStr);
  if (!date) return typeof dateStr === 'string' ? dateStr : '';
  return formatUtils.formatDateOnly(date);
}

function applyTimeToDay({ day, time }: { day: Date; time: Date }): Date {
  return dayjs(day)
    .hour(time.getHours())
    .minute(time.getMinutes())
    .second(time.getSeconds())
    .millisecond(time.getMilliseconds())
    .toDate();
}

function getIsNumberText(text: string): boolean {
  return PARTIAL_NUMBER_TEXT_PATTERN.test(toCanonicalNumberText(text));
}

function getNumberEditStartText({
  value,
  pendingChar,
}: {
  value: number | null;
  pendingChar: string | null;
}): string {
  const text = formatNumberForEditing(value);
  const typedText = `${text}${pendingChar ?? ''}`;
  return getIsNumberText(typedText) ? typedText : text;
}

function parseNumberText(text: string): number | null | undefined {
  const canonicalText = toCanonicalNumberText(text);
  if (canonicalText === '') return null;
  return (
    readCanonicalNumber(canonicalText) ??
    readCanonicalNumber(readLoneGroupSeparatorAsDecimalPoint(canonicalText))
  );
}

function readCanonicalNumber(canonicalText: string): number | undefined {
  const match = NUMBER_TEXT_PATTERN.exec(canonicalText);
  if (!match) return undefined;
  const [, sign = '', integerPart = '', fractionPart, exponent] = match;
  if (`${integerPart}${fractionPart ?? ''}`.replace(/_/g, '') === '') {
    return undefined;
  }
  const num = Number(
    [
      sign,
      integerPart.replace(/_/g, ''),
      fractionPart === undefined ? '' : `.${fractionPart}`,
      exponent === undefined ? '' : `e${exponent}`,
    ].join(''),
  );
  return Number.isFinite(num) ? num : undefined;
}

function readLoneGroupSeparatorAsDecimalPoint(canonicalText: string): string {
  const hasLoneGroupSeparator =
    PUNCTUATION_GROUP_SEPARATORS.includes(
      getNumberSeparators().groupSeparator,
    ) &&
    !canonicalText.includes('.') &&
    canonicalText.split('_').length === 2;
  return hasLoneGroupSeparator
    ? canonicalText.replace('_', '.')
    : canonicalText;
}

function toCanonicalNumberText(text: string): string {
  const { groupSeparator, decimalSeparators, exponentSeparator } =
    getNumberSeparators();
  return Array.from(
    formatUtils
      .toAsciiDigits(
        foldNumberText(text)
          .replace(BIDI_MARKS, '')
          .replaceAll(exponentSeparator, 'E'),
      )
      .trim(),
  )
    .map((char) => {
      if (char === groupSeparator || char === ARABIC_THOUSANDS_SEPARATOR) {
        return '_';
      }
      if (
        decimalSeparators.includes(char) ||
        char === ARABIC_DECIMAL_SEPARATOR
      ) {
        return '.';
      }
      return char === '_' ? '?' : char;
    })
    .join('');
}

function foldNumberText(text: string): string {
  return text
    .replace(/[\uff01-\uff5e]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - FULL_WIDTH_OFFSET),
    )
    .replace(/[\u00a0\u202f\u3000]/g, ' ')
    .replace(/[\u3002\uff61]/g, '.')
    .replace(/\u30fc/g, '-');
}

function getNumberSeparators(): NumberSeparators {
  const language = i18next.language;
  const cached = numberSeparatorsByLanguage.get(language);
  if (cached) {
    return cached;
  }
  const parts = [
    ...new Intl.NumberFormat(language).formatToParts(12345.6),
    ...new Intl.NumberFormat(language, {
      notation: 'scientific',
    }).formatToParts(1.5),
  ];
  const groupSeparator = readNumberPart({
    parts,
    type: 'group',
    fallback: ',',
  });
  const decimalSeparator = readNumberPart({
    parts,
    type: 'decimal',
    fallback: '.',
  });
  const separators = {
    groupSeparator,
    exponentSeparator: readNumberPart({
      parts,
      type: 'exponentSeparator',
      fallback: 'E',
    }),
    decimalSeparators:
      decimalSeparator === '.' || groupSeparator === '.'
        ? [decimalSeparator]
        : [decimalSeparator, '.'],
  };
  numberSeparatorsByLanguage.set(language, separators);
  return separators;
}

function readNumberPart({
  parts,
  type,
  fallback,
}: {
  parts: Intl.NumberFormatPart[];
  type: Intl.NumberFormatPartTypes;
  fallback: string;
}): string {
  return foldNumberText(
    parts.find((part) => part.type === type)?.value ?? fallback,
  ).replace(BIDI_MARKS, '');
}

const numberSeparatorsByLanguage = new Map<string, NumberSeparators>();
const BIDI_MARKS = /[\u200e\u200f\u061c]/g;
const PARTIAL_NUMBER_TEXT_PATTERN = /^[-+]?[\d_]*(?:\.\d*)?(?:[eE][-+]?\d*)?$/;
const ARABIC_DECIMAL_SEPARATOR = '\u066b';
const ARABIC_THOUSANDS_SEPARATOR = '\u066c';
const FULL_WIDTH_OFFSET = 0xfee0;
const PUNCTUATION_GROUP_SEPARATORS = ['.', ','];
const NUMBER_TEXT_PATTERN =
  /^([-+]?)([1-9]\d{0,2}(?:_\d{3})+|\d*)(?:\.(\d*))?(?:[eE]([-+]?\d+))?$/;

export const dataGridCellValues = {
  getTextCellValue,
  getNumberCellValue,
  formatNumberForDisplay,
  formatNumberForEditing,
  getDateCellValue,
  getOptionCellValue,
  getEmptyCellValue,
  parseLocalDate,
  formatDateToString,
  parseDateTime,
  formatDateTimeForDisplay,
  formatDateForDisplay,
  applyTimeToDay,
  getIsNumberText,
  getNumberEditStartText,
  parseNumberText,
};

type NumberSeparators = {
  groupSeparator: string;
  exponentSeparator: string;
  decimalSeparators: string[];
};
