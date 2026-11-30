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
  ])('parses %s', (text, expected) => {
    expect(parseTime(text)).toBe(expected);
  });

  it.each(['24:00', '13pm', '9:60', '9m', '9.', '9 m', 'abc'])(
    'rejects %s',
    (text) => {
      expect(parseTime(text)).toBeNull();
    },
  );
});
