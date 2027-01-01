export const bexioSearch = { toValue };

function toValue({ value, operator }: { value: unknown; operator: string }): unknown {
  if (!MULTI_VALUE_OPERATORS.includes(operator)) {
    return value;
  }
  return listOf(value)
    .filter((part) => part !== undefined && part !== null)
    .map((part) => (typeof part === 'string' ? part.trim() : JSON.stringify(part)))
    .filter((part) => part !== '');
}

function listOf(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return [value];
  }
  return parseList(value) ?? value.split(',');
}

function parseList(value: string): unknown[] | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

const MULTI_VALUE_OPERATORS = ['in', 'not_in'];
