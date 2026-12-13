import { describe, expect, it } from 'vitest';

import { bulkUtils } from '@/features/all-items/lib/bulk-utils';

describe('bulkUtils.settleAll', () => {
  it('resolves once every task has finished', async () => {
    const finished: string[] = [];
    await bulkUtils.settleAll([
      delay(20).then(() => finished.push('slow')),
      delay(1).then(() => finished.push('fast')),
    ]);

    expect(finished.sort()).toEqual(['fast', 'slow']);
  });

  it('waits for the slower tasks before rejecting with the first failure', async () => {
    const finished: string[] = [];
    const failure = new Error('first failure');

    await expect(
      bulkUtils.settleAll([
        Promise.reject(failure),
        delay(20).then(() => finished.push('slow write')),
      ]),
    ).rejects.toBe(failure);
    expect(finished).toEqual(['slow write']);
  });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
