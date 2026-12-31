import { HttpError } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clickupGetTaskComments } from '../src/lib/actions/comments/clickup-get-task-comments';
import { getClickupTaskComments } from '../src/lib/actions/comments/get-task-comments';
import { clickUpRateLimit } from '../src/lib/common/rate-limit';
import { mockClickUp, reply, runAction } from './clickup-test-helpers';

const READ_STEPS = [
  ['builder step', getClickupTaskComments],
  ['agent step', clickupGetTaskComments],
] as const;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('clickUpRateLimit.retry', () => {
  it('runs the request again after a 429', async () => {
    const request = vi.fn().mockRejectedValueOnce(httpError(429)).mockResolvedValue('done');
    const result = clickUpRateLimit.retry({ request });
    await vi.runAllTimersAsync();
    expect(await result).toBe('done');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('gives up after 60 seconds and throws the 429', async () => {
    const start = Date.now();
    const request = vi.fn().mockRejectedValue(httpError(429));
    const result = expect(clickUpRateLimit.retry({ request })).rejects.toThrow('429');
    await vi.runAllTimersAsync();
    await result;
    expect(Date.now() - start).toBe(60_000);
  });

  it.each([401, 404, 500])('throws a %i at once', async (status) => {
    const request = vi.fn().mockRejectedValue(httpError(status));
    await expect(clickUpRateLimit.retry({ request })).rejects.toThrow(String(status));
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('Get Task Comments under a rate limit', () => {
  it('returns complete replies when the limit clears', async () => {
    const answers = [reply(429, {}), { comments: [{ id: 'r1', date: '1' }] }];
    mockClickUp((call) => (call.path.endsWith('/reply') ? answers.shift() : threads(1)));
    const output = runAction(getClickupTaskComments, { task_id: 't1' });
    await vi.runAllTimersAsync();
    expect(await output).toEqual({
      comments: [{ id: '0', date: '1', reply_count: 1, replies: [{ id: 'r1', date: '1' }] }],
    });
  });

  it('stops asking once the limit does not clear, and marks every thread it left out', async () => {
    const start = Date.now();
    const calls = mockClickUp((call) => (call.path.endsWith('/reply') ? reply(429, {}) : threads(20)));
    const output = runAction(getClickupTaskComments, { task_id: 't1' });
    await vi.runAllTimersAsync();
    const { comments } = (await output) as { comments: { replies_error?: string }[] };
    expect(comments).toHaveLength(20);
    expect(comments.every(({ replies_error }) => Boolean(replies_error))).toBe(true);
    expect(Date.now() - start).toBe(60_000);
    expect(new Set(calls.filter(({ path }) => path.endsWith('/reply')).map(({ path }) => path)).size).toBe(3);
  });
});

describe('Include Replies', () => {
  it.each(READ_STEPS)('%s: off sends one request and adds no reply keys', async (_name, action) => {
    const calls = mockClickUp(() => threads(2));
    const output = await runAction(action, { task_id: 't1', include_replies: 'no' });
    expect(calls).toHaveLength(1);
    expect(output).toEqual(threads(2));
  });
});

function threads(count: number) {
  return {
    comments: Array.from({ length: count }, (_, index) => ({ id: String(index), date: '1', reply_count: 1 })),
  };
}

function httpError(status: number): HttpError {
  return new HttpError(undefined, { status, responseBody: {} });
}
