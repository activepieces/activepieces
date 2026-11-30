import { describe, expect, it } from 'vitest';

import { normalizeHex } from '@/app/routes/chat-with-ai/lib/normalize-hex';

describe('normalizeHex', () => {
  it('expands and uppercases short hex', () => {
    expect(normalizeHex('abc')).toBe('#AABBCC');
    expect(normalizeHex('#abc')).toBe('#AABBCC');
  });

  it('rejects partial and non-hex input', () => {
    expect(normalizeHex('#12')).toBeNull();
    expect(normalizeHex('#1234')).toBeNull();
    expect(normalizeHex('#GGGGGG')).toBeNull();
    expect(normalizeHex('x#abc')).toBeNull();
  });

  it('accepts a missing hash and surrounding spaces', () => {
    expect(normalizeHex('ABC')).toBe('#AABBCC');
    expect(normalizeHex(' #abc ')).toBe('#AABBCC');
  });
});
