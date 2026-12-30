function toFormBody(fields: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([key, value]) =>
      flattenFormField({ key, value })
    )
  );
}

function triStateValue({
  value,
  displayName,
}: {
  value: unknown;
  displayName: string;
}): boolean | undefined {
  if (value === true || value === false) return value;
  if (value === undefined || value === null) return undefined;
  const text = typeof value === 'string' ? value.trim().toLowerCase() : null;
  if (text === '' || text === 'unchanged' || text === 'leave unchanged') {
    return undefined;
  }
  if (text === 'yes' || text === 'true') return true;
  if (text === 'no' || text === 'false') return false;
  throw new Error(
    `${displayName} must be Yes, No or Leave unchanged, got ${JSON.stringify(
      value
    )}.`
  );
}

function flattenFormField({
  key,
  value,
}: {
  key: string;
  value: unknown;
}): [string, string][] {
  if (value === null || value === undefined || value === '') {
    return [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      flattenFormField({ key: `${key}[${index}]`, value: item })
    );
  }
  if (isPlainObject(value)) {
    return Object.entries(value).flatMap(([subKey, item]) =>
      flattenFormField({ key: `${key}[${subKey}]`, value: item })
    );
  }
  return [[key, String(value)]];
}

function toStripeAmount({
  amount,
  currency,
}: {
  amount: number;
  currency: string;
}): number {
  return Math.round(amount * minorUnitsPerMajor({ currency }));
}

function fromStripeAmount({
  amount,
  currency,
}: {
  amount: number;
  currency: string;
}): string {
  const perMajor = minorUnitsPerMajor({ currency });
  return (amount / perMajor).toFixed(perMajor === 1 ? 0 : 2);
}

function minorUnitsPerMajor({ currency }: { currency: string }): number {
  return ZERO_DECIMAL_CURRENCIES.includes(currency.toLowerCase()) ? 1 : 100;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function imageUrls({ images }: { images: unknown[] }): string[] {
  return images
    .flat(Infinity)
    .filter(
      (image): image is string =>
        typeof image === 'string' && image.trim() !== ''
    );
}

const ZERO_DECIMAL_CURRENCIES = [
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
];

export const stripeUtils = {
  toFormBody,
  triStateValue,
  imageUrls,
  toStripeAmount,
  fromStripeAmount,
};
