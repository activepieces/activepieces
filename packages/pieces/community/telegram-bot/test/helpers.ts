import {
  ApFile,
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  createMockActionContext,
  Store,
} from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import { telegramBot, telegramBotAuth } from '../src/index';

export function auth(botToken = BOT_TOKEN): AppConnectionValueForAuthProperty<typeof telegramBotAuth> {
  return { type: AppConnectionType.SECRET_TEXT, secret_text: botToken };
}

export function action(name: string) {
  const found = telegramBot.getAction(name);
  if (!found) {
    throw new Error(`no action ${name}`);
  }
  return found;
}

export function trigger() {
  const found = telegramBot.getTrigger('new_telegram_message');
  if (!found) {
    throw new Error('no trigger');
  }
  return found;
}

export function run({ name, props, extra = {} }: RunParams) {
  return action(name).run({
    ...createMockActionContext({ propsValue: props }),
    auth: auth(),
    ...extra,
  });
}

export function triggerContext({
  botToken = BOT_TOKEN,
  webhookUrl = '',
  updateTypes,
  store = memoryStore().store,
}: TriggerContextParams = {}) {
  return {
    ...createMockActionContext({ propsValue: { update_types: updateTypes } }),
    auth: auth(botToken),
    store,
    webhookUrl,
    payload: { body: {}, headers: {}, queryParams: {} },
  };
}

export function stubTelegram(answer: (request: SentRequest) => FakeAnswer = () => ({})) {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const requests: SentRequest[] = [];
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const request = { url: String(url), method: String(init.method), text: bodyText(init.body) };
    requests.push(request);
    const { status = 200, body = { ok: true, result: {} } } = answer(request);
    return body instanceof Uint8Array
      ? new Response(Buffer.from(body), { status })
      : new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });
  });
  return requests;
}

export function stubNetworkError(message: string) {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('fetch failed', { cause: new Error(message) });
  });
}

export function telegramError({ description, status = 400 }: { description: string; status?: number }): FakeAnswer {
  return { status, body: { ok: false, error_code: status, description } };
}

export function json(request: SentRequest): Record<string, unknown> {
  return JSON.parse(request.text);
}

export function hasFormField({ request, name, value }: { request: SentRequest; name: string; value: string }) {
  return request.text.includes(`name="${name}"\r\n\r\n${value}\r\n`);
}

export function file(content = 'x') {
  return new ApFile('a.jpg', Buffer.from(content));
}

export function memoryStore() {
  const values = new Map<string, string>();
  const store: Store = {
    put: async <T>(key: string, value: T) => {
      values.set(key, JSON.stringify(value));
      return value;
    },
    get: async <T>(key: string): Promise<T | null> => JSON.parse(values.get(key) ?? 'null'),
    delete: async (key: string) => {
      values.delete(key);
    },
  };
  return { values, store };
}

export function fakeBot({ webhookUrl = '', updates = [] }: { webhookUrl?: string; updates?: Update[] } = {}) {
  const bot: FakeBot = { webhookUrl, secret: '', updates: [...updates], calls: [] };
  const requests = stubTelegram((request) => {
    const method = request.url.split('/').pop() ?? '';
    bot.calls.push(method);
    if (method === 'getWebhookInfo') {
      return { body: { ok: true, result: { url: bot.webhookUrl } } };
    }
    if (method === 'getUpdates') {
      const { offset } = json(request);
      const latest = typeof offset === 'number' ? bot.updates.slice(offset) : bot.updates;
      return { body: { ok: true, result: latest } };
    }
    if (method === 'deleteWebhook') {
      bot.webhookUrl = '';
    }
    if (method === 'setWebhook') {
      const body = json(request);
      bot.webhookUrl = String(body['url']);
      bot.secret = String(body['secret_token']);
      if (body['drop_pending_updates'] === true) {
        bot.updates = [];
      }
    }
    return { body: { ok: true, result: true } };
  });
  return { bot, requests };
}

function bodyText(body: unknown): string {
  if (body === undefined || body === null) {
    return '';
  }
  return Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
}

export const BOT_TOKEN = '123456:EXAMPLE';

export const MEDIA_STEPS = ['send_media', 'telegram_send_photo_or_video'];

export type SentRequest = { url: string; method: string; text: string };

export type Update = Record<string, unknown> & { update_id: number };

type FakeBot = {
  webhookUrl: string;
  secret: string;
  updates: Update[];
  calls: string[];
};

type FakeAnswer = { status?: number; body?: unknown };

type TriggerContextParams = {
  botToken?: string;
  webhookUrl?: string;
  updateTypes?: string[];
  store?: Store;
};

type RunParams = {
  name: string;
  props: Record<string, unknown>;
  extra?: Record<string, unknown>;
};
