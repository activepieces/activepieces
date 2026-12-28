import { describe, expect, it } from 'vitest';

import { lockUntilDropped } from '@/app/routes/chat-with-ai/lib/lock-until-dropped';

describe('lockUntilDropped', () => {
  it('unlocks when the send was dropped', async () => {
    const states: boolean[] = [];
    await lockUntilDropped({
      send: () => Promise.resolve(false),
      setLocked: (locked) => states.push(locked),
    });
    expect(states).toEqual([true, false]);
  });

  it('unlocks when the send throws', async () => {
    const states: boolean[] = [];
    await lockUntilDropped({
      send: () => Promise.reject(new Error('network')),
      setLocked: (locked) => states.push(locked),
    });
    expect(states).toEqual([true, false]);
  });

  it('stays locked when the send was accepted', async () => {
    const states: boolean[] = [];
    await lockUntilDropped({
      send: () => Promise.resolve(true),
      setLocked: (locked) => states.push(locked),
    });
    expect(states).toEqual([true]);
  });
});
