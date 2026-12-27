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
  return getNumberFormatter({
    language: i18next.language,
    fractionDigits: getFractionDigitCount(value),
  }).format(value);
}

function getFractionDigitCount(value: number): number {
  const [mantissa = '', exponent = '0'] = String(Math.abs(value)).split('e');
  const mantissaFractionDigits = mantissa.split('.')[1]?.length ?? 0;
  return Math.min(
    Math.max(mantissaFractionDigits - Number(exponent), 0),
    MAX_FRACTION_DIGITS,
  );
}

function getNumberFormatter({
  language,
  fractionDigits,
}: {
  language: string | undefined;
  fractionDigits: number;
}): Intl.NumberFormat {
  const key = `${language}|${fractionDigits}`;
  const cached = numberFormatterByKey.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.NumberFormat(language, {
    maximumFractionDigits: fractionDigits,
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
  return NUMBER_TEXT_PATTERN.test(text.trim());
}

function getNumberEditStartText({
  value,
  pendingChar,
}: {
  value: number | null;
  pendingChar: string | null;
}): string {
  const text = String(value ?? '');
  const typedText = `${text}${pendingChar ?? ''}`;
  return getIsNumberText(typedText) ? typedText : text;
}

function parseNumberText(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed.replace(',', '.'));
  return Number.isFinite(num) ? num : undefined;
}

const NUMBER_TEXT_PATTERN = /^[-+]?\d*(?:[.,]\d*)?(?:[eE][-+]?\d*)?$/;

export const dataGridCellValues = {
  getTextCellValue,
  getNumberCellValue,
  formatNumberForDisplay,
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
