import { describe, expect, it } from 'vitest';

import { parseTime } from '@/app/routes/chat-with-ai/lib/parse-time';

describe('parseTime', () => {
  it.each([
    ['9', '09:00'],
    ['12', '12:00'],
    ['12am', '00:00'],
    ['12pm', '12:00'],
    ['930', '09:30'],
    ['9.30', '09:30'],
    ['7:45 p.m.', '19:45'],
    ['PM 7:45', '19:45'],
    ['٩:٣٠', '09:30'],
  ])('parses %s', (text, expected) => {
    expect(parseTime(text)).toBe(expected);
  });

  it('parses the strings the field displays in the browser locale', () => {
    const format = (hour: number, minute: number) =>
      new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(2000, 0, 1, hour, minute));
    expect(parseTime(format(9, 31))).toBe('09:31');
    expect(parseTime(format(21, 5))).toBe('21:05');
  });

  it.each(['24:00', '13pm', '9:60', '9m', '9.', '9 m', 'abc'])(
    'rejects %s',
    (text) => {
      expect(parseTime(text)).toBeNull();
    },
  );
});
