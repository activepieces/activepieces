function digits({
  value,
  label,
  required,
}: {
  value: unknown;
  label: string;
  required: boolean;
}): string | undefined {
  const cleaned = textOf({ value }).replace(/[\s\-().]/g, '').replace(/^\+/, '');
  if (!cleaned) {
    if (required) {
      throw new Error(`${label} is required.`);
    }
    return undefined;
  }
  if (!/^\d+$/.test(cleaned)) {
    throw new Error(`${label} must contain digits only, for example ${label === 'Country Code' ? '91' : '9876543210'}.`);
  }
  return cleaned;
}

function required({ value, label }: { value: unknown; label: string }): string {
  const text = textOf({ value });
  if (!text) {
    throw new Error(`${label} is required.`);
  }
  return text;
}

function optional({ value }: { value: unknown }): string | undefined {
  const text = textOf({ value });
  return text || undefined;
}

function email({ value, required: isRequired }: { value: unknown; required: boolean }): string | undefined {
  const text = textOf({ value });
  if (!text) {
    if (isRequired) {
      throw new Error('Recipient Email is required.');
    }
    return undefined;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    throw new Error(`"${text}" is not a valid email address.`);
  }
  return text;
}

function variables({ value }: { value: unknown }): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, item]): [string, string] => [key.trim(), textOf({ value: item })])
      .filter(([key, item]) => key !== '' || item !== '')
      .filter(([key]) => !RESERVED_PARAMS.includes(key.toLowerCase()))
      .map(([key, item]): [string, string] => {
        if (!key) {
          throw new Error(`A variable with the value "${item}" has no name. Add the variable name from your Authkey template.`);
        }
        if (!item) {
          throw new Error(`Variable "${key}" is empty. Fill in a value or remove the variable.`);
        }
        return [key, item];
      })
  );
}

function textOf({ value }: { value: unknown }): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value === undefined || value === null) {
    return '';
  }
  return JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const authkeyInput = { digits, required, optional, email, variables, textOf };

export const RESERVED_PARAMS = ['authkey', 'mobile', 'country_code', 'email'];
