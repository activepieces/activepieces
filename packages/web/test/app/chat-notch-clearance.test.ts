import { describe, expect, it } from 'vitest';

import { clearanceValue } from '@/app/components/chat-panel/chat-notch-clearance';

describe('chat notch clearance', () => {
  it('offsets past the notch when chat is on and closed', () => {
    expect(clearanceValue({ chatOn: true, chatWidth: 'closed' })).toMatch(
      /^\d+(\.\d+)?px$/,
    );
  });
  it('uses the default inset when chat is off', () => {
    expect(
      clearanceValue({ chatOn: false, chatWidth: 'closed' }),
    ).toBeUndefined();
  });
  it('uses the default inset when embedded without full chat (chat off)', () => {
    expect(
      clearanceValue({ chatOn: false, chatWidth: 'closed' }),
    ).toBeUndefined();
  });
  it('uses the default inset while chat is open and the notch is hidden', () => {
    for (const chatWidth of ['left', 'right', 'sheet', 'full']) {
      expect(clearanceValue({ chatOn: true, chatWidth })).toBeUndefined();
    }
  });
});
