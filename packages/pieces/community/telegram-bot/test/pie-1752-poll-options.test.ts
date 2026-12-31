import { afterEach, describe, expect, test, vi } from 'vitest';
import { json, run, stubTelegram } from './helpers';

const options = (count: number) => Array.from({ length: count }, (_, i) => `o${i}`);

const poll = async ({ name, count, extra = {} }: PollParams) => {
  const requests = stubTelegram();
  await run({ name, props: { chat_id: '1', question: 'q', options: options(count), ...extra } });
  return json(requests[0]);
};

afterEach(() => vi.unstubAllGlobals());

describe.each(['send_poll', 'telegram_send_poll'])('PIE-1752 options in %s', (name) => {
  test.each([1, 2, 10, 11, 12])('%i options are sent', async (count) => {
    expect((await poll({ name, count }))['options']).toEqual(options(count));
  });

  test.each([0, 13])('%i options are refused', async (count) => {
    await expect(poll({ name, count })).rejects.toThrow('A poll requires between 1 and 12 options.');
  });

  test('a quiz accepts its twelfth option as the right one and no thirteenth', async () => {
    const quiz = (correct: number) =>
      poll({ name, count: 12, extra: { type: 'quiz', correct_option_id: correct } });
    expect((await quiz(11))['correct_option_id']).toBe(11);
    await expect(quiz(12)).rejects.toThrow(/between 0 and 11/);
  });
});

type PollParams = {
  name: string;
  count: number;
  extra?: Record<string, unknown>;
};
