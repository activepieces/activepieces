import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildStartedAt } from '@/app/routes/chat-with-ai/lib/build-started-at';

describe('buildStartedAt', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the first time for the same build and phase', () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const first = buildStartedAt({ buildId: 'same', phase: 'testing' });
    vi.setSystemTime(new Date('2026-01-01T00:00:30.000Z'));
    expect(buildStartedAt({ buildId: 'same', phase: 'testing' })).toBe(first);
  });

  it('starts again for a new phase', () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const detecting = buildStartedAt({ buildId: 'phases', phase: 'detecting' });
    vi.setSystemTime(new Date('2026-01-01T00:00:30.000Z'));
    expect(buildStartedAt({ buildId: 'phases', phase: 'testing' })).not.toBe(
      detecting,
    );
  });
});
