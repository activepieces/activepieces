import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { composeRefs } from '@/lib/compose-refs';

describe('composeRefs', () => {
  it('sets object refs and calls callback refs with the node', () => {
    const objectRef = createRef<string>();
    const callbackRef = vi.fn();

    composeRefs(objectRef, callbackRef, undefined)('node');

    expect(objectRef.current).toBe('node');
    expect(callbackRef).toHaveBeenCalledWith('node');
  });

  it('returns a cleanup that runs each ref cleanup and clears the other refs', () => {
    const objectRef = createRef<string>();
    const cleanup = vi.fn();
    const refWithCleanup = vi.fn(() => cleanup);
    const refWithoutCleanup = vi.fn();

    const runCleanup = composeRefs(
      objectRef,
      refWithCleanup,
      refWithoutCleanup,
    )('node');
    if (typeof runCleanup !== 'function') {
      throw new Error('Expected a cleanup');
    }
    runCleanup();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(refWithCleanup).toHaveBeenCalledTimes(1);
    expect(refWithoutCleanup).toHaveBeenLastCalledWith(null);
    expect(objectRef.current).toBeNull();
  });

  it('returns no cleanup when no ref has one, so React calls the refs with null', () => {
    expect(
      composeRefs(
        createRef<string>(),
        vi.fn<(node: string | null) => void>(),
      )('node'),
    ).toBeUndefined();
  });
});
