function decodeOnce(calendarId: string): string {
  try {
    return decodeURIComponent(calendarId);
  } catch {
    return calendarId;
  }
}

function encode(calendarId: string): string {
  return encodeURIComponent(decodeOnce(calendarId.trim()));
}

export const calendarIdUtils = { encode };
