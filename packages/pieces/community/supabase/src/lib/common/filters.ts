import { isNil } from '@activepieces/pieces-framework';
import { isRecord } from './is-record';

export const rowFilters = {
  build({ operator, value }: { operator: unknown; value: unknown }): RowFilter {
    const code = resolveCode(operator);
    switch (code) {
      case 'is_null':
        return { operator: 'is', value: 'null' };
      case 'is_not_null':
        return { operator: 'not.is', value: 'null' };
      case 'in':
        return { operator: 'in', value: `(${readList(value).map(quoteItem).join(',')})` };
      case 'contains':
        return { operator: 'cs', value: containmentText(value) };
      case 'containedBy':
        return { operator: 'cd', value: containmentText(value) };
      default:
        return { operator: code, value: String(value) };
    }
  },
  buildForMatch({ operator, value, values }: { operator: unknown; value: unknown; values: unknown }): RowFilter {
    const code = resolveCode(operator);
    if (code === 'in') {
      if (readList(values).length === 0) {
        throw new Error(`Add at least one value for the condition '${LABELS.in}'.`);
      }
      return rowFilters.build({ operator: code, value: values });
    }
    if (code !== 'is_null' && code !== 'is_not_null' && (isNil(value) || value === '')) {
      throw new Error(`Value is required for the condition '${LABELS[code]}'.`);
    }
    return rowFilters.build({ operator: code, value });
  },
  columnName(column: string): string {
    if (column.trim() === '') {
      throw new Error('Choose the column to filter by.');
    }
    if (NOT_A_FILTER_ALONE.includes(column)) {
      return `"${column}"`;
    }
    const path = column.split('.');
    const last = path[path.length - 1];
    if (!NOT_A_FILTER_AT_THE_END.includes(last)) {
      return column;
    }
    if (column.includes('->')) {
      throw new Error(`Supabase cannot filter by '${column}', because it reads '.${last}' at the end as a setting.`);
    }
    return [...path.slice(0, -1), `"${last}"`].join('.');
  },
};

function resolveCode(operator: unknown): FilterCode {
  const wanted = String(operator).trim().toLowerCase();
  const code = CODES.find(
    (candidate) => candidate.toLowerCase() === wanted || LABELS[candidate].toLowerCase() === wanted
  );
  if (!code) {
    throw new Error(`Unknown condition '${operator}'. Use one of: ${CODES.join(', ')}.`);
  }
  return code;
}

function readList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : splitText(isNil(value) ? '' : String(value).trim());
}

function splitText(text: string): unknown[] {
  if (text.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) {
        const isFlat = parsed.every((item) => !isRecord(item) && !Array.isArray(item));
        return isFlat ? JSON.parse(quoteNumbers(text)) : parsed;
      }
    } catch {
      return splitCommas(text);
    }
  }
  return splitCommas(text);
}

function quoteNumbers(jsonText: string): string {
  return jsonText.replace(/"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*/g, (token) =>
    /^"|[eE]/.test(token) ? token : `"${token}"`
  );
}

function splitCommas(text: string): string[] {
  const parts = text.match(/\s*"(?:[^"\\]|\\.)*"(?=\s*(?:,|$))|[^,]+/g) ?? [];
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => (/^"[^]*"$/.test(part) ? part.slice(1, -1).replace(/\\([^])/g, '$1') : part));
}

function quoteItem(item: unknown): string {
  const text = isRecord(item) || Array.isArray(item) ? JSON.stringify(item) : String(item);
  return text === '' || /[,()"\\]|^\s|\s$/.test(text) ? `"${text.replace(/(["\\])/g, '\\$1')}"` : text;
}

function containmentText(value: unknown): string {
  if (Array.isArray(value)) {
    return `{${value.join(',')}}`;
  }
  return isRecord(value) ? JSON.stringify(value) : String(value);
}

const NOT_A_FILTER_ALONE = ['select', 'columns', 'on_conflict'];
const NOT_A_FILTER_AT_THE_END = ['order', 'limit', 'offset', 'and', 'or'];
const LABELS = {
  eq: 'Equals',
  neq: 'Does not equal',
  gt: 'Greater than',
  gte: 'Greater than or equal to',
  lt: 'Less than',
  lte: 'Less than or equal to',
  like: 'Matches pattern',
  ilike: 'Matches pattern, any case',
  is: 'Is',
  in: 'Is one of',
  contains: 'Contains',
  containedBy: 'Is contained by',
  is_null: 'Is null',
  is_not_null: 'Is not null',
};
const CODES: FilterCode[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'like',
  'ilike',
  'is',
  'in',
  'contains',
  'containedBy',
  'is_null',
  'is_not_null',
];

type FilterCode = keyof typeof LABELS;
type RowFilter = { operator: string; value: string };
