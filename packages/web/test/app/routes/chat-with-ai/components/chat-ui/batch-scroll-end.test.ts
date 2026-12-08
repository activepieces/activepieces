import { describe, expect, it } from 'vitest';

import { batchScrollEnd } from '@/app/routes/chat-with-ai/components/chat-ui/batch-scroll-end';

describe('batchScrollEnd', () => {
  it('is false when everything fits', () => {
    expect(
      batchScrollEnd({ scrollLeft: 0, clientWidth: 400, scrollWidth: 400 }),
    ).toBe(false);
  });

  it('is true while there is more to the right', () => {
    expect(
      batchScrollEnd({ scrollLeft: 0, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(true);
    expect(
      batchScrollEnd({ scrollLeft: 200, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(true);
  });

  it('is false at the end, even with a sub-pixel gap', () => {
    expect(
      batchScrollEnd({ scrollLeft: 400, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(false);
    expect(
      batchScrollEnd({ scrollLeft: 399.5, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(false);
  });

  it('is false at the end of a right-to-left table, where scrollLeft is negative', () => {
    expect(
      batchScrollEnd({ scrollLeft: -400, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(false);
    expect(
      batchScrollEnd({ scrollLeft: -200, clientWidth: 400, scrollWidth: 800 }),
    ).toBe(true);
  });
});
