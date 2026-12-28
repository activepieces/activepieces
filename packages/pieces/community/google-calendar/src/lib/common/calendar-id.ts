function decodeOnce(calendarId: string): string {
  try {
    return decodeURIComponent(calendarId);
  } catch {
    return calendarId;
  }
}

function assertCalendarId(calendarId: unknown): asserts calendarId is string {
  if (typeof calendarId !== 'string' || calendarId.trim() === '') {
    throw new Error('Calendar is required. Select a calendar or pass a calendar ID such as "primary".');
  }
}

function decode(calendarId: unknown): string {
  assertCalendarId(calendarId);
  return decodeOnce(calendarId.trim());
}

function encode(calendarId: unknown): string {
  return encodeURIComponent(decode(calendarId));
}

export const calendarIdUtils = { encode, decode, assertCalendarId };
