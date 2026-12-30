import { afterEach, describe, expect, test, vi } from 'vitest';
import { fakeBot, memoryStore, trigger, triggerContext, Update } from './helpers';

const FLOW_URL = 'https://ap.example/flow-A';
const WAITING: Update = { update_id: 7, message: { text: 'sent while republishing' } };

const publishFlow = async () => {
  const { bot } = fakeBot({ updates: [{ update_id: 1, message: { text: 'old' } }] });
  const context = triggerContext({ webhookUrl: FLOW_URL });
  await trigger().onEnable(context);
  const deliver = (secret: string) =>
    trigger().run({
      ...context,
      payload: {
        body: WAITING,
        headers: { 'x-telegram-bot-api-secret-token': secret },
        queryParams: {},
      },
    });
  const republish = async () => {
    await trigger().onDisable({ ...context, isRepublish: true });
    bot.updates.push(WAITING);
    await trigger().onEnable({ ...context, isRepublish: true });
  };
  return { bot, context, deliver, republish };
};

afterEach(() => vi.unstubAllGlobals());

describe('republishing the trigger', () => {
  test('the first publish drops old updates', async () => {
    const { bot } = await publishFlow();
    expect(bot.updates).toEqual([]);
  });

  test('a republish keeps updates that are waiting', async () => {
    const { bot, republish } = await publishFlow();
    await republish();
    expect(bot.updates).toEqual([WAITING]);
    expect(bot.webhookUrl).toBe(FLOW_URL);
  });

  test('an update accepted before a republish still starts a run after it', async () => {
    const { bot, deliver, republish } = await publishFlow();
    const secretBefore = bot.secret;
    await republish();
    expect(await deliver(secretBefore)).toEqual([WAITING]);
    expect(await deliver(bot.secret)).toEqual([WAITING]);
    expect(await deliver('wrong')).toEqual([]);
  });

  test('a republish that finds no stored secret creates one', async () => {
    const { bot, context } = await publishFlow();
    const { store, values } = memoryStore();
    await trigger().onEnable({ ...context, store, isRepublish: true });
    expect(bot.secret).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.fromEntries(values)).toEqual({
      telegram_webhook_secret_token: JSON.stringify(bot.secret),
      telegram_webhook_bot_id: JSON.stringify('123456'),
    });
  });

  test('turning the flow off and on again uses a new secret', async () => {
    const { bot, context } = await publishFlow();
    const first = bot.secret;
    await trigger().onDisable(context);
    await trigger().onEnable(context);
    expect(bot.secret).not.toBe(first);
  });
});
