import { ErrorCode } from '@activepieces/core-utils';

import { api } from '@/lib/api';

export const runEach = async <TItem, TValue>(
  items: TItem[],
  run: (item: TItem) => Promise<TValue>,
): Promise<RunEachResult<TItem, TValue>> => {
  const settled = await Promise.allSettled(
    items.map(async (item) => run(item)),
  );
  const done: RunEachDone<TItem, TValue>[] = [];
  const failed: RunEachFailure<TItem>[] = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      done.push({ item: items[index], value: result.value });
    } else {
      failed.push({ item: items[index], error: result.reason });
    }
  });
  const quota = failed.find(({ error }) =>
    api.isApError(error, ErrorCode.QUOTA_EXCEEDED),
  );
  if (done.length === 0 && quota) {
    throw quota.error;
  }
  return { done, failed };
};

type RunEachDone<TItem, TValue> = { item: TItem; value: TValue };

type RunEachFailure<TItem> = { item: TItem; error: unknown };

export type RunEachResult<TItem, TValue> = {
  done: RunEachDone<TItem, TValue>[];
  failed: RunEachFailure<TItem>[];
};
