import { describe, expect, it } from 'vitest';

import {
  CARD_BORDER,
  NOTCH_GAP,
  notchClearanceStyle,
} from '@/app/components/chat-panel/chat-notch-clearance';
import { NOTCH } from '@/app/components/chat-panel/chat-notch-geometry';

describe('notchClearanceStyle', () => {
  it('clears the notch while it is shown', () => {
    expect(notchClearanceStyle(true)).toEqual({
      '--notch-clearance': `${NOTCH + NOTCH_GAP - CARD_BORDER}px`,
      '--notch-clearance-bottom': `${NOTCH + NOTCH_GAP}px`,
    });
  });
  it('sets nothing while the notch is hidden', () => {
    expect(notchClearanceStyle(false)).toBeUndefined();
  });
});
