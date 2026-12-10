const EARLIEST_SUPPORTED_DATE_MS = Date.UTC(2000, 0, 1);
const NUMERIC_PATTERN = /^\d+$/;

function toUnixSeconds({ value, label }: { value: unknown; label: string }): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const text = String(value).trim();
  const millis = typeof value === 'number' ? value : NUMERIC_PATTERN.test(text) ? Number(text) : Date.parse(text);
  if (!Number.isFinite(millis)) {
    throw new Error(`${label} is not a valid date.`);
  }
  if (millis < EARLIEST_SUPPORTED_DATE_MS) {
    throw new Error(
      `${label} resolved to a date before 2000. If you mapped a Chargebee timestamp (Unix seconds, such as current_term_end), multiply it by 1000 or pass an ISO date like 2026-12-01T00:00:00Z.`
    );
  }
  return Math.floor(millis / 1000);
}

function requireWhenOption({
  value,
  label,
  option,
}: {
  value: number | undefined;
  label: string;
  option: string;
}): number {
  if (value === undefined) {
    throw new Error(`${label} is required when the option is "${option}".`);
  }
  return value;
}

export { requireWhenOption, toUnixSeconds };
