export const workelValidation = {
  normalizeDate({ value, field }: { value: string | undefined | null; field: string }): string | undefined {
    if (isBlank(value)) return undefined;
    const datePart = String(value).trim().slice(0, 10);
    if (!DATE_RE.test(datePart)) {
      throw new Error(`${field} must be a date in YYYY-MM-DD format (got "${value}").`);
    }
    return datePart;
  },

  normalizeTime({ value, field }: { value: string | undefined | null; field: string }): string | undefined {
    if (isBlank(value)) return undefined;
    const trimmed = String(value).trim();
    const hhmm = trimmed.length === 8 ? trimmed.slice(0, 5) : trimmed;
    if (!TIME_RE.test(hhmm)) {
      throw new Error(`${field} must be a 24-hour time in HH:mm format (got "${value}").`);
    }
    return hhmm;
  },

  isBlank,
};

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
