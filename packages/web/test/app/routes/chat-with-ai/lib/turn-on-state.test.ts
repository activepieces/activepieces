import { describe, expect, it } from 'vitest';

import { turnOnState } from '@/app/routes/chat-with-ai/lib/turn-on-state';

describe('turnOnState', () => {
  it('stays locked after the reply until the flow is fetched again, so the button never flashes back on', () => {
    expect(
      turnOnState({
        enabled: false,
        lockedAt: 100,
        dataUpdatedAt: 50,
        chatFailed: false,
      }),
    ).toBe('locked');
  });

  it('shows On once the flow is live', () => {
    expect(
      turnOnState({
        enabled: true,
        lockedAt: 100,
        dataUpdatedAt: 200,
        chatFailed: false,
      }),
    ).toBe('on');
  });

  it('offers Turn on again when the fresh flow is still off or the reply failed', () => {
    expect(
      turnOnState({
        enabled: false,
        lockedAt: 100,
        dataUpdatedAt: 200,
        chatFailed: false,
      }),
    ).toBe('ready');
    expect(
      turnOnState({
        enabled: false,
        lockedAt: 100,
        dataUpdatedAt: 50,
        chatFailed: true,
      }),
    ).toBe('ready');
  });
});
