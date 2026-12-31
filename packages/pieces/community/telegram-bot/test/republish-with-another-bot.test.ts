import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  json,
  memoryStore,
  stubTelegram,
  telegramError,
  trigger,
  triggerContext,
  Update,
} from './helpers';

const FLOW_URL = 'https://ap.example/flow-A';
const TOKEN_1 = '111:EXAMPLE-ONE';
const TOKEN_1_RENEWED = '111:EXAMPLE-RENEWED';
const TOKEN_2 = '222:EXAMPLE-TWO';
const SECRET_KEY = 'telegram_webhook_secret_token';
const BOT_ID_KEY = 'telegram_webhook_bot_id';
const OLD_SECRET = 'a'.repeat(64);

const waiting = (id: number): Update => ({ update_id: id, message: { text: `waiting ${id}` } });

const newBot = (updates: Update[] = []): Bot => ({
  webhookUrl: '',
  secret: '',
  updates,
  refusesWebhook: false,
});

const setup = () => {
  const bot1 = newBot();
  const bot2 = newBot([waiting(20), waiting(21)]);
  stubTelegram((request) => {
    const bot = request.url.includes('/bot111:') ? bot1 : bot2;
    const method = request.url.split('/').pop();
    if (method === 'getWebhookInfo') {
      return { body: { ok: true, result: { url: bot.webhookUrl } } };
    }
    if (method === 'deleteWebhook') {
      bot.webhookUrl = '';
    }
    if (method === 'setWebhook') {
      if (bot.refusesWebhook) {
        return telegramError({ description: 'Bad Request: bad webhook' });
      }
      const body = json(request);
      bot.webhookUrl = String(body['url']);
      bot.secret = String(body['secret_token']);
      if (body['drop_pending_updates'] === true) {
        bot.updates = [];
      }
    }
    return { body: { ok: true, result: true } };
  });

  const { store, values } = memoryStore();
  const contextFor = (botToken: string) =>
    triggerContext({ botToken, webhookUrl: FLOW_URL, store });
  const publish = (botToken: string) => trigger().onEnable(contextFor(botToken));
  const turnOff = (botToken: string) => trigger().onDisable(contextFor(botToken));
  const turnOffToRepublish = (botToken: string) =>
    trigger().onDisable({ ...contextFor(botToken), isRepublish: true });
  const turnOnToRepublish = (botToken: string) =>
    trigger().onEnable({ ...contextFor(botToken), isRepublish: true });
  const republish = async (botToken: string) => {
    await turnOffToRepublish(botToken);
    await turnOnToRepublish(botToken);
  };
  const deliver = ({ secret, botToken }: { secret: string; botToken: string }) =>
    trigger().run({
      ...contextFor(botToken),
      payload: {
        body: waiting(99),
        headers: { 'x-telegram-bot-api-secret-token': secret },
        queryParams: {},
      },
    });
  return {
    bot1,
    bot2,
    contextFor,
    deliver,
    publish,
    republish,
    store,
    turnOff,
    turnOffToRepublish,
    turnOnToRepublish,
    values,
  };
};

afterEach(() => vi.unstubAllGlobals());

describe('republishing after the connection moved to another bot', () => {
  test('messages of the old bot no longer start runs, those of the new bot do', async () => {
    const { bot1, bot2, deliver, publish, republish } = setup();
    await publish(TOKEN_1);
    await republish(TOKEN_2);
    expect(bot1.webhookUrl).toBe(FLOW_URL);
    expect(await deliver({ secret: bot1.secret, botToken: TOKEN_2 })).toEqual([]);
    expect(await deliver({ secret: bot2.secret, botToken: TOKEN_2 })).toEqual([waiting(99)]);
  });

  test('updates that waited at the new bot are dropped', async () => {
    const { bot2, publish, republish } = setup();
    await publish(TOKEN_1);
    await republish(TOKEN_2);
    expect(bot2.updates).toEqual([]);
  });

  test('the next republish keeps the secret and the waiting updates of the new bot', async () => {
    const { bot2, publish, republish, turnOffToRepublish, turnOnToRepublish } = setup();
    await publish(TOKEN_1);
    await republish(TOKEN_2);
    const secret = bot2.secret;
    await turnOffToRepublish(TOKEN_2);
    bot2.updates.push(waiting(22));
    await turnOnToRepublish(TOKEN_2);
    expect(bot2.secret).toBe(secret);
    expect(bot2.updates).toEqual([waiting(22)]);
  });

  test('going back to the first bot counts as another bot again', async () => {
    const { bot1, bot2, deliver, publish, republish } = setup();
    await publish(TOKEN_1);
    await republish(TOKEN_2);
    bot1.updates.push(waiting(10));
    await republish(TOKEN_1);
    expect(bot1.updates).toEqual([]);
    expect(await deliver({ secret: bot2.secret, botToken: TOKEN_1 })).toEqual([]);
  });

  test('a new bot that refused the webhook is still a new bot on the next try', async () => {
    const { bot1, bot2, deliver, publish, republish, values } = setup();
    await publish(TOKEN_1);
    bot2.refusesWebhook = true;
    await expect(republish(TOKEN_2)).rejects.toThrow(/bad webhook/);
    expect(values.has(BOT_ID_KEY)).toBe(false);
    bot2.refusesWebhook = false;
    await republish(TOKEN_2);
    expect(bot2.updates).toEqual([]);
    expect(await deliver({ secret: bot1.secret, botToken: TOKEN_2 })).toEqual([]);
  });
});

describe('republishing with the same bot', () => {
  test.each([
    ['the same token', TOKEN_1],
    ['the same token with spaces around it', ` ${TOKEN_1} `],
    ['a renewed token', TOKEN_1_RENEWED],
  ])('%s keeps the secret and the waiting updates', async (_title, token) => {
    const { bot1, publish, turnOffToRepublish, turnOnToRepublish } = setup();
    await publish(TOKEN_1);
    const secret = bot1.secret;
    await turnOffToRepublish(token);
    bot1.updates.push(waiting(10));
    await turnOnToRepublish(token);
    expect(bot1.secret).toBe(secret);
    expect(bot1.updates).toEqual([waiting(10)]);
  });

  test('a refused webhook does not lose the secret or the waiting updates', async () => {
    const { bot1, publish, republish } = setup();
    await publish(TOKEN_1);
    const secret = bot1.secret;
    bot1.updates.push(waiting(10));
    bot1.refusesWebhook = true;
    await expect(republish(TOKEN_1)).rejects.toThrow(/bad webhook/);
    bot1.refusesWebhook = false;
    await republish(TOKEN_1);
    expect(bot1.secret).toBe(secret);
    expect(bot1.updates).toEqual([waiting(10)]);
  });
});

describe('turning the flow on without a republish', () => {
  test('is a first publish, also when old values are still stored', async () => {
    const { bot1, contextFor, publish } = setup();
    await publish(TOKEN_1);
    const secret = bot1.secret;
    bot1.updates.push(waiting(10));
    await trigger().onEnable({ ...contextFor(TOKEN_1), isRepublish: false });
    expect(bot1.secret).not.toBe(secret);
    expect(bot1.updates).toEqual([]);
  });
});

describe('the first republish after an upgrade from 0.9.7', () => {
  test.each([
    ['0.9.7 removed its secret', null],
    ['0.9.7 left its secret behind', OLD_SECRET],
  ])('%s: it counts as a first publish, the next one keeps everything', async (_title, oldSecret) => {
    const { bot1, store, turnOffToRepublish, turnOnToRepublish } = setup();
    if (oldSecret !== null) {
      await store.put(SECRET_KEY, oldSecret);
    }
    bot1.updates.push(waiting(10));
    await turnOnToRepublish(TOKEN_1);
    const secret = bot1.secret;
    expect(secret).toMatch(/^[a-f0-9]{64}$/);
    expect(secret).not.toBe(OLD_SECRET);
    expect(bot1.updates).toEqual([]);

    await turnOffToRepublish(TOKEN_1);
    bot1.updates.push(waiting(11));
    await turnOnToRepublish(TOKEN_1);
    expect(bot1.secret).toBe(secret);
    expect(bot1.updates).toEqual([waiting(11)]);
  });

  test('a flow still running with its 0.9.7 secret keeps accepting updates', async () => {
    const { deliver, store } = setup();
    await store.put(SECRET_KEY, OLD_SECRET);
    expect(await deliver({ secret: OLD_SECRET, botToken: TOKEN_1 })).toEqual([waiting(99)]);
    expect(await deliver({ secret: 'wrong', botToken: TOKEN_1 })).toEqual([]);
  });
});

describe('what is stored', () => {
  test('only the secret and the bot ID, never the rest of the token', async () => {
    const { bot1, publish, values } = setup();
    await publish(` ${TOKEN_1} `);
    expect(Object.fromEntries(values)).toEqual({
      [SECRET_KEY]: JSON.stringify(bot1.secret),
      [BOT_ID_KEY]: JSON.stringify('111'),
    });
  });

  test('a token without a bot ID is not stored', async () => {
    const { publish, values } = setup();
    await publish('no-colon-example');
    expect([...values.keys()]).toEqual([SECRET_KEY]);
  });

  test('turning the flow off removes both', async () => {
    const { publish, turnOff, values } = setup();
    await publish(TOKEN_1);
    await turnOff(TOKEN_1);
    expect(values.size).toBe(0);
  });
});

type Bot = {
  webhookUrl: string;
  secret: string;
  updates: Update[];
  refusesWebhook: boolean;
};
