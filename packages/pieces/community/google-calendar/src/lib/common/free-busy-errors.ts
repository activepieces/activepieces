function hintForReason(reason: string): string {
  if (reason === 'tooManyCalendarsRequested') {
    return 'select at most 50 calendars';
  }
  if (reason === 'internalError' || reason === 'backendError') {
    return 'Google had a temporary error; try again';
  }
  return 'check the calendar ID and that it is shared with the connected account';
}

function describeCalendar({ calendarId, reasons }: { calendarId: string; reasons: string[] }): string {
  const hints = [...new Set(reasons.map(hintForReason))];
  return `${calendarId} (${reasons.join(', ')}): ${hints.join('; ')}`;
}

export const freeBusyErrors = { describeCalendar, hintForReason };
