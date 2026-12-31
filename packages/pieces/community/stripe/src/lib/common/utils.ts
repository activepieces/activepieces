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

export const stripeUtils = { toFormBody, triStateValue, imageUrls };
