export type DictionaryInputItem = {
  key: string;
  value: string;
  id: string;
};

export function getDuplicateKeys(items: DictionaryInputItem[]): Set<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of items) {
    if (item.key === '') {
      continue;
    }
    if (seen.has(item.key)) {
      duplicates.add(item.key);
    } else {
      seen.add(item.key);
    }
  }
  return duplicates;
}

export function hasDuplicateKeys(items: DictionaryInputItem[]): boolean {
  return getDuplicateKeys(items).size > 0;
}

export function recordsEqual(
  first: Record<string, string>,
  second: Record<string, string>,
): boolean {
  const firstKeys = Object.keys(first);
  const secondKeys = Object.keys(second);
  if (firstKeys.length !== secondKeys.length) {
    return false;
  }
  return firstKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(second, key) && first[key] === second[key],
  );
}

export function toRecord(items: DictionaryInputItem[]): Record<string, string> {
  return Object.fromEntries(
    items.map((item): [string, string] => [item.key, item.value]),
  );
}
