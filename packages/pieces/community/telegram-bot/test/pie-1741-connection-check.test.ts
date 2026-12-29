import { afterEach, describe, expect, test, vi } from 'vitest';
import { telegramBotAuth } from '../src/index';
import {
  auth,
  BOT_TOKEN,
  fakeBot,
  run,
  stubNetworkError,
  stubTelegram,
  telegramError,
  trigger,
  triggerContext,
} from './helpers';

const API = 'https://api.telegram.org';

const server = {
  apiUrl: 'http://localhost:3000',
  publicUrl: 'http://localhost:4200',
  mintOidcToken: async () => '',
};

const validate = async (botToken: string) => {
  if (!telegramBotAuth.validate) {
    throw new Error('the connection has no check');
  }
  return telegramBotAuth.validate({ auth: botToken, server });
};

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1741 checking the connection', () => {
  test.each([BOT_TOKEN, ` ${BOT_TOKEN}\n`])('a right token is accepted (%j)', async (botToken) => {
    const requests = stubTelegram();
    expect(await validate(botToken)).toEqual({ valid: true });
    expect(requests.map(({ url }) => url)).toEqual([`${API}/bot${BOT_TOKEN}/getMe`]);
  });

  test.each([
    [401, 'Unauthorized'],
    [404, 'Not Found'],
  ])('a wrong token is refused (%i)', async (status, description) => {
    stubTelegram(() => telegramError({ description, status }));
    expect(await validate('wrong')).toEqual({
      valid: false,
      error: 'Telegram does not accept this bot token. Copy it again from BotFather.',
    });
  });

  test('a network failure is reported as such, with its reason', async () => {
    stubNetworkError('getaddrinfo ENOTFOUND api.telegram.org');
    expect(await validate(BOT_TOKEN)).toEqual({
      valid: false,
      error:
        'Telegram could not be reached to check this bot token: fetch failed (getaddrinfo ENOTFOUND api.telegram.org)',
    });
  });

  test('a short outage does not refuse a right token', async () => {
    let calls = 0;
    stubTelegram(() => {
      calls += 1;
      return calls < 3 ? { status: 502, body: { ok: false } } : {};
    });
    expect(await validate(BOT_TOKEN)).toEqual({ valid: true });
    expect(calls).toBe(3);
  });

  test('a busy Telegram is not reported as a wrong token', async () => {
    const description = 'Too Many Requests: retry after 5';
    stubTelegram(() => telegramError({ description, status: 429 }));
    expect(await validate(BOT_TOKEN)).toEqual({
      valid: false,
      error: `Telegram could not be reached to check this bot token: ${description}`,
    });
  });

  test('an answer that is not from Telegram is refused', async () => {
    stubTelegram(() => ({ body: '<html></html>' }));
    expect(await validate(BOT_TOKEN)).toMatchObject({ valid: false });
  });

  test('the reason never repeats the entered value', async () => {
    stubNetworkError(`cannot open ${API}/bot${BOT_TOKEN}/getMe`);
    const result = JSON.stringify(await validate(BOT_TOKEN));
    expect(result.includes(BOT_TOKEN)).toBe(false);
    expect(result).toContain('cannot open');
  });
});

describe('PIE-1741 spaces around a saved token', () => {
  const botToken = ` ${BOT_TOKEN} `;
  const spaced = { auth: auth(botToken) };

  test('are removed in an action', async () => {
    const requests = stubTelegram();
    await run({ name: 'get_chat', props: { chat_id: '1' }, extra: spaced });
    expect(requests[0].url).toBe(`${API}/bot${BOT_TOKEN}/getChat`);
  });

  test.each(['get_file', 'telegram_get_file'])('are removed in both requests of %s', async (name) => {
    const requests = stubTelegram(({ url }) =>
      url.endsWith('/getFile')
        ? { body: { ok: true, result: { file_id: 'f', file_path: 'photos/a.jpg' } } }
        : { body: new Uint8Array([1]) }
    );
    await run({ name, props: { file_id: 'f', download: true }, extra: spaced });
    expect(requests.map(({ url }) => url)).toEqual([
      `${API}/bot${BOT_TOKEN}/getFile`,
      `${API}/file/bot${BOT_TOKEN}/photos/a.jpg`,
    ]);
  });

  test('are removed in Custom API Call', async () => {
    const requests = stubTelegram();
    await run({
      name: 'custom_api_call',
      props: { method: 'GET', url: { url: '/getMe' }, headers: {}, queryParams: {} },
      extra: spaced,
    });
    expect(requests[0].url).toBe(`${API}/bot${BOT_TOKEN}/getMe`);
  });

  test('are removed in every request of the trigger', async () => {
    const { requests } = fakeBot();
    const context = triggerContext({ botToken, webhookUrl: 'https://ap.example/flow-A' });
    await trigger().test(context);
    await trigger().onEnable(context);
    await trigger().onDisable(context);
    expect(requests.map(({ url }) => url)).toEqual(
      ['getWebhookInfo', 'getUpdates', 'setWebhook', 'getWebhookInfo', 'deleteWebhook'].map(
        (method) => `${API}/bot${BOT_TOKEN}/${method}`
      )
    );
  });
});
