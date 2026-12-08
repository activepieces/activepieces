import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';

function label({
  key,
  labels,
}: {
  key: string;
  labels?: Record<string, string>;
}): string {
  const own = labels?.[key]?.trim();
  if (own) return own;
  const words = key
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_.-]+/)
    .filter(Boolean);
  if (words.length === 0) return key;
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      const acronym = ACRONYMS.get(lower);
      if (acronym) return acronym;
      return index === 0
        ? `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`
        : lower;
    })
    .join(' ');
}

function value(raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'boolean') return raw ? t('Yes') : t('No');
  if (typeof raw === 'string' || typeof raw === 'number') return String(raw);
  const files = fileNames(raw);
  if (files) return files.join(', ');
  if (Array.isArray(raw) && raw.every(isScalar)) {
    return raw.map(value).join(', ');
  }
  return JSON.stringify(raw);
}

function readable(raw: unknown): boolean {
  return (
    raw == null ||
    isScalar(raw) ||
    fileNames(raw) !== null ||
    (Array.isArray(raw) && raw.every(isScalar))
  );
}

function fileNames(raw: unknown): string[] | null {
  const items = Array.isArray(raw) ? raw : [raw];
  const names = items.map(fileName);
  return items.length > 0 && names.every((name) => name !== undefined)
    ? (names as string[])
    : null;
}

function fileName(item: unknown): string | undefined {
  if (!isObject(item)) return undefined;
  const named = [item['fileName'], item['filename']].find(isText);
  if (named) return named;
  const name = item['name'];
  return isText(name) && FILE_KEYS.some((key) => key in item)
    ? name
    : undefined;
}

function isText(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.trim().length > 0;
}

function isScalar(raw: unknown): boolean {
  return (
    typeof raw === 'string' ||
    typeof raw === 'number' ||
    typeof raw === 'boolean'
  );
}

const FILE_KEYS = [
  'size',
  'mimeType',
  'mediaType',
  'contentType',
  'extension',
  'url',
  'data',
  'base64',
];

const ACRONYMS = new Map(
  [
    'API',
    'BCC',
    'CC',
    'CSV',
    'HTML',
    'ID',
    'IDs',
    'IP',
    'JSON',
    'PDF',
    'URL',
    'URLs',
    'UUID',
  ].map((word) => [word.toLowerCase(), word]),
);

export const fieldText = { label, value, readable };
