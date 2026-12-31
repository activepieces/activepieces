import { isObject } from './request';
import { formatDateOnly, toBiginDateTimeValue } from './helpers';

function parseSelection(selected: unknown): PickedRecord {
  const record = readSnapshot(selected) ?? readPlainId(selected);
  const id = record?.['id'];
  if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '') {
    throw new Error('Pick a record from the list or map its ID');
  }
  return { ...record, id: String(id) };
}

function isSnapshot(selected: unknown): boolean {
  return readSnapshot(selected) !== undefined;
}

function pick({ selected, values, skip }: { selected: unknown; values: unknown; skip: string[] }): Record<string, unknown> {
  const snapshot = parseSelection(selected);
  return Object.fromEntries(
    Object.entries(isObject(values) ? values : {})
      .filter(([apiName, value]) => !skip.includes(apiName) && !isEmpty(value))
      .filter(([apiName, value]) => (apiName in snapshot ? !isSame({ value, base: snapshot[apiName] }) : value !== false))
      .map(([apiName, value]) => [apiName, toBiginDateTimeValue(value)])
  );
}

function hasAny({ record }: { record: Record<string, unknown> }): boolean {
  return Object.keys(record).some((key) => key !== 'id');
}

function assertAny({ record }: { record: Record<string, unknown> }): void {
  if (!hasAny({ record })) {
    throw new Error('Nothing to update. Change at least one field.');
  }
}

function readSnapshot(selected: unknown): Record<string, unknown> | undefined {
  if (isObject(selected)) return selected;
  if (typeof selected !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(selected);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function readPlainId(selected: unknown): Record<string, unknown> | undefined {
  if (typeof selected === 'number') return { id: String(selected) };
  return typeof selected === 'string' ? { id: selected.trim() } : undefined;
}

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

function isSame({ value, base }: { value: unknown; base: unknown }): boolean {
  if (base === null || base === undefined) return value === false;
  if (typeof value === 'boolean') return value === Boolean(base);
  if (isObject(base) && 'id' in base) return String(value) === String(base['id']);
  if (typeof value === 'number' || typeof base === 'number') return Number(value) === Number(base);
  if (Array.isArray(value) || Array.isArray(base)) return isSameSet({ value, base });
  if (typeof value === 'string' && typeof base === 'string') return isSameText({ value, base });
  return String(value) === String(base);
}

function isSameSet({ value, base }: { value: unknown; base: unknown }): boolean {
  if (!Array.isArray(value) || !Array.isArray(base)) return false;
  const left = new Set(value.map(toSetKey));
  const right = new Set(base.map(toSetKey));
  return left.size === right.size && [...left].every((key) => right.has(key));
}

function toSetKey(item: unknown): string {
  if (!isObject(item)) return String(item);
  if ('participant' in item) return `${String(item['type'])}|${String(item['participant'])}`;
  return String(item['name'] ?? item['id']);
}

function isSameText({ value, base }: { value: string; base: string }): boolean {
  const left = normalizeText(value);
  const right = normalizeText(base);
  if (left === right) return true;
  if (!isIsoDateTime(left)) return false;
  if (isIsoDateTime(right)) return Date.parse(left) === Date.parse(right);
  return /^\d{4}-\d{2}-\d{2}$/.test(right) && formatDateOnly(left) === right;
}

function normalizeText(text: string): string {
  return text.replace(/\r\n/g, '\n').trim();
}

function isIsoDateTime(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(text);
}

export const recordChanges = {
  parseSelection,
  isSnapshot,
  pick,
  hasAny,
  assertAny,
};

type PickedRecord = Record<string, unknown> & { id: string };
