const periodKey = (text: string): string =>
  text.toLowerCase().replace(/[\s.]/g, '');

const localePeriod = (hour: number): string | undefined =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', hour12: true })
    .formatToParts(new Date(2000, 0, 1, hour))
    .find((part) => part.type === 'dayPeriod')?.value;

const periodOf = (text: string): 'am' | 'pm' | null => {
  const key = periodKey(text);
  const am = localePeriod(9);
  const pm = localePeriod(21);
  if (key === 'am' || (am !== undefined && key === periodKey(am))) return 'am';
  if (key === 'pm' || (pm !== undefined && key === periodKey(pm))) return 'pm';
  return null;
};

export const parseTime = (text: string): string | null => {
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?\s*([^\d\s].*)?$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const suffix = match[3];
  if (minutes > 59) return null;
  let resolved = hours;
  if (suffix !== undefined) {
    const period = periodOf(suffix);
    if (period === null || hours < 1 || hours > 12) return null;
    resolved = (hours % 12) + (period === 'pm' ? 12 : 0);
  } else if (hours > 23) {
    return null;
  }
  return `${String(resolved).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0',
  )}`;
};
