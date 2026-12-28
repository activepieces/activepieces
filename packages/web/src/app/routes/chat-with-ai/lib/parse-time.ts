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

const toAsciiDigits = (text: string): string =>
  text.replace(/\p{Nd}/gu, (char) => {
    let start = char.codePointAt(0) ?? 0;
    while (/^\p{Nd}$/u.test(String.fromCodePoint(start - 1))) start -= 1;
    return String(((char.codePointAt(0) ?? 0) - start) % 10);
  });

export const parseTime = (text: string): string | null => {
  const match =
    /^(?:([^\d\s][^\d]*?)\s*)?(\d{1,2})(?:[:.]?(\d{2}))?\s*([^\d\s].*)?$/.exec(
      toAsciiDigits(text.trim()),
    );
  if (!match) return null;
  const [, prefix, hourText, minuteText, trailing] = match;
  if (prefix !== undefined && trailing !== undefined) return null;
  const suffix = prefix ?? trailing;
  const hours = Number(hourText);
  const minutes = Number(minuteText ?? 0);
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
