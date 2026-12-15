import { describe, expect, it } from 'vitest';
import { eventOutputSchema, searchEventsAllCalendarsActionOutputSchema } from '../src/lib/output-schemas';

describe('PIE-1293 event fields in the Friendly data picker', () => {
  it('lists description, location, guests, Meet link, series ID and all-day dates', () => {
    const keys = eventOutputSchema.fields.map((field) => field.key);
    expect(keys).toEqual(expect.arrayContaining(['description', 'location', 'attendees', 'hangoutLink', 'recurringEventId']));
    const start = eventOutputSchema.fields.find((field) => field.key === 'start');
    const end = eventOutputSchema.fields.find((field) => field.key === 'end');
    expect(start && 'children' in start ? start.children?.map((child) => child.key) : []).toContain('date');
    expect(end && 'children' in end ? end.children?.map((child) => child.key) : []).toContain('date');
  });

  it('Search Events in All Calendars lists skipped_calendars', () => {
    expect(searchEventsAllCalendarsActionOutputSchema.fields.map((field) => field.key)).toContain('skipped_calendars');
  });
});
