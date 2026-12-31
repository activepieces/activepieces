import { createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { telegramBotAuth } from '../src/index';
import {
  BOT_TOKEN,
  fakeBot,
  json,
  MEDIA_STEPS,
  memoryStore,
  run,
  stubNetworkError,
  stubTelegram,
  telegramError,
  trigger,
  triggerContext,
} from './helpers';

const FLOW_URL = 'https://ap.example/flow-A';

const server = {
  apiUrl: 'http://localhost:3000',
  publicUrl: 'http://localhost:4200',
  mintOidcToken: async () => '',
};

const validate = async (botToken: string) => telegramBotAuth.validate?.({ auth: botToken, server });

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (error: Error) => error.message
  );

afterEach(() => vi.unstubAllGlobals());

describe('connection check, unusual answers', () => {
  test.each([
    [500, 'Internal Server Error'],
    [403, 'Forbidden'],
  ])('status %i is not reported as a wrong token', async (status, description) => {
    stubTelegram(() => telegramError({ description, status }));
    expect(await validate(BOT_TOKEN)).toEqual({
      valid: false,
      error: `Telegram could not be reached to check this bot token: ${description}`,
    });
  });

  test('an error page of a proxy gives the status', async () => {
    stubTelegram(() => ({ status: 502, body: '<html>Bad gateway</html>' }));
    expect(await validate(BOT_TOKEN)).toEqual({
      valid: false,
      error: 'Telegram could not be reached to check this bot token: status 502',
    });
  });

  test.each([[{ ok: false }], [null], [[]], [{}]])('a 200 answer of %j is refused', async (body) => {
    stubTelegram(() => ({ body }));
    expect(await validate(BOT_TOKEN)).toMatchObject({ valid: false });
  });

  test.each(['', '   '])('an empty token (%j) gives a readable reason', async (botToken) => {
    stubNetworkError('no route');
    expect(await validate(botToken)).toEqual({
      valid: false,
      error: 'Telegram could not be reached to check this bot token: fetch failed (no route)',
    });
  });
});

describe('trigger when Telegram fails', () => {
  test('a network failure while turning off removes the stored secret and is reported', async () => {
    fakeBot();
    const { store, values } = memoryStore();
    const context = triggerContext({ webhookUrl: FLOW_URL, store });
    await trigger().onEnable(context);
    expect([...values.keys()]).toEqual(['telegram_webhook_secret_token', 'telegram_webhook_bot_id']);
    stubNetworkError('no route');
    await expect(trigger().onDisable(context)).rejects.toThrow('fetch failed');
    expect(values.size).toBe(0);
  });

  test('a failed deleteWebhook is reported', async () => {
    stubTelegram(({ url }) =>
      url.endsWith('/getWebhookInfo')
        ? { body: { ok: true, result: { url: FLOW_URL } } }
        : telegramError({ description: 'Internal Server Error', status: 500 })
    );
    await expect(trigger().onDisable(triggerContext({ webhookUrl: FLOW_URL }))).rejects.toThrow(
      /Internal Server Error/
    );
  });

  test('a refused setWebhook fails the publish', async () => {
    stubTelegram(() => telegramError({ description: 'Bad Request: bad webhook' }));
    await expect(trigger().onEnable(triggerContext({ webhookUrl: FLOW_URL }))).rejects.toThrow(
      /bad webhook/
    );
  });

  test('a test that Telegram refuses fails instead of returning nothing', async () => {
    stubTelegram(({ url }) =>
      url.endsWith('/getUpdates')
        ? telegramError({ description: 'Conflict: other getUpdates request', status: 409 })
        : { body: { ok: true, result: { url: '' } } }
    );
    await expect(trigger().test(triggerContext())).rejects.toThrow(/Conflict/);
  });

  test('the chosen types reach setWebhook', async () => {
    const { requests } = fakeBot();
    await trigger().onEnable(triggerContext({ webhookUrl: FLOW_URL, updateTypes: ['poll'] }));
    expect(json(requests[0])).toMatchObject({ url: FLOW_URL, allowed_updates: ['poll'] });
  });
});

describe.each(['get_file', 'telegram_get_file'])('%s when something fails', (name) => {
  const getFile = async ({ write, downloadStatus = 200 }: GetFileParams) => {
    stubTelegram(({ url }) =>
      url.endsWith('/getFile')
        ? { body: { ok: true, result: { file_id: 'f', file_path: 'documents/a.pdf' } } }
        : { status: downloadStatus, body: new Uint8Array([1]) }
    );
    const { files } = createMockActionContext({ propsValue: {} });
    return errorOf(
      run({ name, props: { file_id: 'f', download: true }, extra: { files: { ...files, write } } })
    );
  };

  test('a failed download stores nothing and does not name the token', async () => {
    const write = vi.fn(async () => 'link');
    const message = await getFile({ write, downloadStatus: 404 });
    expect(message).toContain('404');
    expect(message.includes(BOT_TOKEN)).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  test('a file that cannot be stored fails the step', async () => {
    const write = async () => {
      throw new Error('file is too big');
    };
    expect(await getFile({ write })).toBe('file is too big');
  });

  test('an unknown file ID shows the reason of Telegram', async () => {
    stubTelegram(() => telegramError({ description: 'Bad Request: invalid file_id' }));
    expect(await errorOf(run({ name, props: { file_id: '' } }))).toContain('invalid file_id');
  });
});

describe.each(MEDIA_STEPS)('%s with unusual input', (name) => {
  const send = (media: unknown) =>
    run({ name, props: { chat_id: '1', media_type: 'photo', media } });

  test.each([[null], ['text'], [[]], [{ photo: 5 }], [{ photo: {} }], [{ photo: { data: 'x' } }]])(
    'media %j is refused before a request',
    async (media) => {
      const requests = stubTelegram();
      expect(await errorOf(send(media))).toBe('No media defined. Provide either a file or an id.');
      expect(requests).toEqual([]);
    }
  );

  test('a refused text value is not repeated in the error', async () => {
    const requests = stubTelegram(() =>
      telegramError({ description: 'Too Many Requests: retry after 5', status: 429 })
    );
    const message = await errorOf(send({ photo: 'PASTEDCONTENT' }));
    expect(requests[0].text).toContain('PASTEDCONTENT');
    expect(message).toContain('retry after 5');
    expect(message.includes('PASTEDCONTENT')).toBe(false);
  });
});

type GetFileParams = {
  write: () => Promise<string>;
  downloadStatus?: number;
};
