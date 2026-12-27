import { describe, expect, it } from 'vitest';

import { parseHex } from '@/app/routes/chat-with-ai/lib/parse-hex';
import { formatUtils } from '@/lib/format-utils';

describe('parseTime', () => {
  it.each([
    ['9', '09:00'],
    ['9:30', '09:30'],
    ['930', '09:30'],
    ['9:30 pm', '21:30'],
    ['12 am', '00:00'],
    ['12pm', '12:00'],
    ['17.45', '17:45'],
  ])('reads %s as %s', (text, expected) => {
    expect(formatUtils.parseTime(text)).toBe(expected);
  });

  it.each(['24:00', '9:75', '13 pm', 'noon', ''])('rejects %s', (text) => {
    expect(formatUtils.parseTime(text)).toBeNull();
  });
});

describe('parseHex', () => {
  it('keeps the case the user typed', () => {
    expect(parseHex('#16a34A')).toBe('#16a34A');
  });

  it('adds the missing #', () => {
    expect(parseHex('fff')).toBe('#fff');
  });

  it.each(['#12345', 'purple', '#ggg'])('rejects %s', (text) => {
    expect(parseHex(text)).toBeNull();
  });
});
