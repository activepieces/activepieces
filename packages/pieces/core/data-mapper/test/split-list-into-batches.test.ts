/// <reference types="vitest/globals" />

import { splitListIntoBatches } from '../src/lib/actions/split-list-into-batches';
import { createMockActionContext } from '@activepieces/pieces-framework';

describe('splitListIntoBatches', () => {
  test('splits a list into batches of the given size, in order, with a smaller last batch', async () => {
    const ctx = createMockActionContext({
      propsValue: { items: [1, 2, 3, 4, 5], batchSize: 2 },
    });
    expect(await splitListIntoBatches.run(ctx)).toEqual([[1, 2], [3, 4], [5]]);
  });

  test('returns no batches for an empty list', async () => {
    const ctx = createMockActionContext({
      propsValue: { items: [], batchSize: 200 },
    });
    expect(await splitListIntoBatches.run(ctx)).toEqual([]);
  });

  test('refuses a batch size that is not a whole number of 1 or more', async () => {
    for (const batchSize of [0, -1, 1.5]) {
      const ctx = createMockActionContext({
        propsValue: { items: [1, 2], batchSize },
      });
      await expect(splitListIntoBatches.run(ctx)).rejects.toThrow('Batch Size must be a whole number of 1 or more');
    }
  });
});
