import { isNil } from '@activepieces/pieces-framework';
import { isRecord } from './is-record';
import { ColumnLookup, SupabaseColumn } from './schema';

export const supabaseRows = {
  async toInsert({ data, lookup }: InsertParams): Promise<Record<string, unknown>> {
    return withoutUntouched({ data, lookup, keepRequired: true });
  },
  async toUpdate({ data, columnsToClear, lookup }: UpdateParams): Promise<Record<string, unknown>> {
    const kept = await withoutUntouched({ data, lookup, keepRequired: false });
    return withSomethingToWrite({ ...kept, ...(await clearedColumns({ columnsToClear, lookup })) });
  },
  async toUpsert({ data, columnsToClear, matchColumns, lookup }: UpsertParams): Promise<Record<string, unknown>> {
    const clearedMatch = matchColumns.find((column) => columnNames(columnsToClear).includes(column));
    if (clearedMatch !== undefined) {
      throw new Error(`'${clearedMatch}' is the match column, so it cannot be emptied. Remove it from Columns to Clear.`);
    }
    const kept = await withoutUntouched({ data, lookup, keepRequired: false });
    const row = { ...kept, ...(await clearedColumns({ columnsToClear, lookup })) };
    return withSomethingToWrite(await withoutBlankMatchValues({ row, matchColumns, lookup }));
  },
  columnKind,
  errorMessage({ message, code }: { message: string; code?: string }): string {
    const prefix = code ? ERROR_PREFIXES[code] : undefined;
    const text = message || 'Unknown error occurred';
    return prefix ? `${prefix}: ${text}` : text;
  },
};

async function withoutUntouched({ data, lookup, keepRequired }: UntouchedParams): Promise<Record<string, unknown>> {
  const entries = Object.entries(isRecord(data) ? data : {}).filter(([, value]) => value !== undefined);
  const needsTypes = entries.some(([, value]) => value === '' || (keepRequired && isEmptyContainer(value)));
  const known = needsTypes ? await lookup() : undefined;
  const columns = known && 'columns' in known ? known.columns : undefined;

  const kept = entries.filter(([name, value]) => {
    const column = columns?.find((candidate) => candidate.name === name);
    if (value === '') {
      return column?.type.toLowerCase() !== 'boolean';
    }
    if (!isEmptyContainer(value)) {
      return true;
    }
    if (!keepRequired) {
      return false;
    }
    return columns ? column !== undefined && !column.isNullable && !column.hasDefault : true;
  });
  return Object.fromEntries(kept);
}

async function clearedColumns({ columnsToClear, lookup }: ClearParams): Promise<Record<string, unknown>> {
  const names = columnNames(columnsToClear);
  if (names.length === 0) {
    return {};
  }
  const known = await lookup();
  const columns = 'columns' in known ? known.columns : [];
  return Object.fromEntries(
    names.map((name) => [name, emptyValueOf(columns.find((column) => column.name === name))])
  );
}

function columnNames(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

async function withoutBlankMatchValues({ row, matchColumns, lookup }: MatchParams): Promise<Record<string, unknown>> {
  const blankColumns = matchColumns.filter((column) => isBlank(row[column]));
  if (blankColumns.length === 0) {
    return row;
  }
  const known = await lookup();
  const refused = blankColumns.find((name) => !canBeBlank({ name, known }));
  if (refused !== undefined) {
    const cause = 'columns' in known ? '' : ` Supabase may fill it in by itself, but this could not be checked: ${known.reason}`;
    throw new Error(`The match column '${refused}' has no value, so no row was written.${cause}`);
  }
  return Object.fromEntries(Object.entries(row).filter(([column]) => !blankColumns.includes(column)));
}

function canBeBlank({ name, known }: { name: string; known: Awaited<ReturnType<ColumnLookup>> }): boolean {
  if (!('columns' in known)) {
    return name === 'id';
  }
  const column = known.columns.find((candidate) => candidate.name === name);
  if (!column) {
    return false;
  }
  return column.isPrimaryKey || column.hasGeneratedDefault || (!known.knowsPrimaryKey && name === 'id');
}

function withSomethingToWrite(row: Record<string, unknown>): Record<string, unknown> {
  if (Object.keys(row).length === 0) {
    throw new Error('Nothing to update: every field is empty. Fill in a field, or pick a column in Columns to Clear.');
  }
  return row;
}

function emptyValueOf(column: SupabaseColumn | undefined): [] | Record<string, never> | null {
  if (!column || column.isNullable) {
    return null;
  }
  switch (columnKind(column.type)) {
    case 'list':
      return [];
    case 'json':
      return {};
    default:
      return null;
  }
}

function columnKind(columnType: string): 'list' | 'json' | 'other' {
  const type = columnType.toLowerCase();
  if (type === 'array' || type.endsWith('[]') || type.startsWith('_')) {
    return 'list';
  }
  return type === 'json' || type === 'jsonb' || type === 'object' ? 'json' : 'other';
}

function isEmptyContainer(value: unknown): boolean {
  return Array.isArray(value) ? value.length === 0 : isRecord(value) && Object.keys(value).length === 0;
}

function isBlank(value: unknown): boolean {
  return isNil(value) || (typeof value === 'string' && value.trim() === '');
}

const ERROR_PREFIXES: Record<string, string> = {
  '23505': 'Duplicate value',
  '23503': 'Foreign key constraint violation',
  '23502': 'Required field missing',
  '42703': 'Column does not exist',
  '42P01': 'Table does not exist',
};

type InsertParams = { data: unknown; lookup: ColumnLookup };
type ClearParams = { columnsToClear: unknown; lookup: ColumnLookup };
type UpdateParams = InsertParams & ClearParams;
type UpsertParams = UpdateParams & { matchColumns: string[] };
type UntouchedParams = InsertParams & { keepRequired: boolean };
type MatchParams = { row: Record<string, unknown>; matchColumns: string[]; lookup: ColumnLookup };
