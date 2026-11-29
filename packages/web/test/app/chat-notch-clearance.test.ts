/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import { notchClearance } from '@/app/components/chat-panel/chat-notch-clearance';

describe('notchClearance', () => {
  it('clears the notch when chat is on and closed', () => {
    expect(
      notchClearance({ chatOn: true, chatWidth: 'closed', phone: false }),
    ).toBe('78px');
  });
  it('keeps the default inset when chat is off or embedded without full chat', () => {
    expect(
      notchClearance({ chatOn: false, chatWidth: 'closed', phone: false }),
    ).toBeUndefined();
  });
  it('keeps the default inset on phones, where the notch is hidden', () => {
    expect(
      notchClearance({ chatOn: true, chatWidth: 'closed', phone: true }),
    ).toBeUndefined();
  });
  it('keeps the default inset while chat is open and the notch is hidden', () => {
    for (const chatWidth of ['left', 'right', 'sheet', 'full'] as const) {
      expect(
        notchClearance({ chatOn: true, chatWidth, phone: false }),
      ).toBeUndefined();
    }
  });
});
