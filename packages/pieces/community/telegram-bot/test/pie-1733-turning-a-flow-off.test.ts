import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  fakeBot,
  memoryStore,
  stubTelegram,
  telegramError,
  trigger,
  triggerContext,
} from './helpers';

const FLOW_A = 'https://ap.example/flow-A';
const FLOW_B = 'https://ap.example/flow-B';

const flow = (webhookUrl: string) => {
  const { store, values } = memoryStore();
  const context = triggerContext({ webhookUrl, store });
  return {
    values,
    enable: () => trigger().onEnable(context),
    disable: () => trigger().onDisable(context),
  };
};

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1733 turning a flow off', () => {
  test('its own webhook is removed', async () => {
    const { bot } = fakeBot({ webhookUrl: FLOW_A });
    await flow(FLOW_A).disable();
    expect(bot.calls).toContain('deleteWebhook');
    expect(bot.webhookUrl).toBe('');
  });

  test('the webhook of another flow stays', async () => {
    const { bot } = fakeBot({ webhookUrl: FLOW_B });
    await flow(FLOW_A).disable();
    expect(bot.calls).not.toContain('deleteWebhook');
    expect(bot.webhookUrl).toBe(FLOW_B);
  });

  test('its own webhook is removed after the address of the server changed', async () => {
    const { bot } = fakeBot({ webhookUrl: 'https://old.example:443/flow-A' });
    await flow(FLOW_A).disable();
    expect(bot.webhookUrl).toBe('');
  });

  test('the webhook of another flow stays after the address of the server changed', async () => {
    const { bot } = fakeBot({ webhookUrl: 'https://old.example/flow-B' });
    await flow(FLOW_A).disable();
    expect(bot.webhookUrl).toBe('https://old.example/flow-B');
  });

  test('a bot without a webhook is left alone', async () => {
    const { bot } = fakeBot();
    await flow(FLOW_A).disable();
    expect(bot.calls).toEqual(['getWebhookInfo']);
  });

  test('two flows on one bot: turning A off keeps B, turning B off removes B', async () => {
    const { bot } = fakeBot();
    const a = flow(FLOW_A);
    const b = flow(FLOW_B);
    await a.enable();
    await b.enable();
    await a.disable();
    expect(bot.webhookUrl).toBe(FLOW_B);
    expect(a.values.size).toBe(0);
    expect([...b.values.keys()]).toEqual(['telegram_webhook_secret_token', 'telegram_webhook_bot_id']);
    await b.disable();
    expect(bot.webhookUrl).toBe('');
    expect(b.values.size).toBe(0);
  });

  test('a Telegram error is reported and the stored secret is still removed', async () => {
    fakeBot();
    const a = flow(FLOW_A);
    await a.enable();
    stubTelegram(() => telegramError({ description: 'Unauthorized', status: 401 }));
    await expect(a.disable()).rejects.toThrow(/Unauthorized/);
    expect(a.values.size).toBe(0);
  });
});
