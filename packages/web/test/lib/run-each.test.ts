/**
 * @vitest-environment jsdom
 */
import { ErrorCode } from '@activepieces/core-utils';
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';

import { runEach } from '@/lib/run-each';

const quotaError = new AxiosError('quota', '402', undefined, undefined, {
  status: 402,
  statusText: '',
  headers: {},
  config: { headers: new AxiosHeaders() },
  data: { code: ErrorCode.QUOTA_EXCEEDED, params: {} },
});

const runFailing =
  (failing: Record<string, unknown>) =>
  (item: string): Promise<string> =>
    item in failing ? Promise.reject(failing[item]) : Promise.resolve(item);

describe('runEach', () => {
  it('rethrows a quota error when nothing succeeded, so the plan dialog opens', async () => {
    await expect(
      runEach(['a', 'b'], runFailing({ a: quotaError, b: new Error('b') })),
    ).rejects.toBe(quotaError);
  });

  it('keeps what succeeded when a later item hits the quota', async () => {
    const result = await runEach(
      ['a', 'b', 'c'],
      runFailing({ b: quotaError }),
    );
    expect(result.done.map(({ item }) => item)).toEqual(['a', 'c']);
    expect(result.failed).toEqual([{ item: 'b', error: quotaError }]);
  });

  it('counts a synchronous throw as that item failing', async () => {
    const boom = new Error('boom');
    const result = await runEach(['a', 'b'], (item) => {
      if (item === 'a') {
        throw boom;
      }
      return Promise.resolve(item);
    });
    expect(result.done.map(({ item }) => item)).toEqual(['b']);
    expect(result.failed).toEqual([{ item: 'a', error: boom }]);
  });

  it('returns every failure without throwing when nothing succeeded and none hit the quota', async () => {
    const a = new Error('a');
    const b = new Error('b');
    const result = await runEach(['a', 'b'], runFailing({ a, b }));
    expect(result).toEqual({
      done: [],
      failed: [
        { item: 'a', error: a },
        { item: 'b', error: b },
      ],
    });
  });
});
