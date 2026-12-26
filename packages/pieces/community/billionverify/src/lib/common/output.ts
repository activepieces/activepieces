type FlatValue = string | number | boolean | null;
export type FlatRecord = Record<string, FlatValue>;

// Flattens nested objects into `parent_child` keys and joins arrays into
// comma-separated strings, so every value maps to one spreadsheet column.
export function flattenRecord(
  value: Record<string, unknown>,
  prefix = ''
): FlatRecord {
  const result: FlatRecord = {};
  for (const [key, item] of Object.entries(value)) {
    const flatKey = prefix ? `${prefix}_${key}` : key;
    if (item === null || item === undefined) {
      result[flatKey] = null;
    } else if (Array.isArray(item)) {
      result[flatKey] = item
        .map((entry) =>
          typeof entry === 'object' && entry !== null
            ? JSON.stringify(entry)
            : String(entry)
        )
        .join(', ');
    } else if (typeof item === 'object') {
      Object.assign(
        result,
        flattenRecord(item as Record<string, unknown>, flatKey)
      );
    } else {
      result[flatKey] = item as FlatValue;
    }
  }
  return result;
}

// Flattens every row and gives all rows the same keys (missing ones are null),
// so a list maps cleanly to table columns.
export function flattenRows(rows: Record<string, unknown>[]): FlatRecord[] {
  const flat = rows.map((row) => flattenRecord(row));
  const keys = [...new Set(flat.flatMap((row) => Object.keys(row)))];
  return flat.map((row) =>
    Object.fromEntries(keys.map((key) => [key, row[key] ?? null]))
  );
}
