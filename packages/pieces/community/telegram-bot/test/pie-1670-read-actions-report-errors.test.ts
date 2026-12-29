import { afterEach, describe, expect, test, vi } from 'vitest';
import { run, stubNetworkError, stubTelegram, telegramError } from './helpers';

const AI_READS: [string, Record<string, unknown>][] = [
  ['telegram_get_bot_info', {}],
  ['telegram_get_chat', { chat_id: '1' }],
  ['telegram_get_chat_member', { chat_id: '1', user_id: '2' }],
  ['telegram_get_chat_member_count', { chat_id: '1' }],
  ['telegram_get_chat_administrators', { chat_id: '1' }],
];

const BUILDER_READS: [string, Record<string, unknown>][] = [
  ['get_chat', { chat_id: '1' }],
  ['get_chat_member', { chat_id: '1', user_id: '2' }],
];

const ALL_READS = [...AI_READS, ...BUILDER_READS];

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1670 read actions', () => {
  test.each(AI_READS)('%s returns the answer', async (name, props) => {
    stubTelegram();
    expect(await run({ name, props })).toEqual({ ok: true, result: {} });
  });

  test.each(ALL_READS)('%s fails on a Telegram error, with its description', async (name, props) => {
    stubTelegram(() => telegramError({ description: 'Bad Request: chat not found' }));
    await expect(run({ name, props })).rejects.toThrow(/Bad Request: chat not found/);
  });

  test.each(ALL_READS)('%s keeps the reason of a network error', async (name, props) => {
    stubNetworkError('getaddrinfo ENOTFOUND api.telegram.org');
    await expect(run({ name, props })).rejects.toMatchObject({
      message: 'fetch failed',
      cause: { message: 'getaddrinfo ENOTFOUND api.telegram.org' },
    });
  });
});
