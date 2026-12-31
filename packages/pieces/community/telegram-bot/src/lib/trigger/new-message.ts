import {
  createTrigger,
  MarkdownVariant,
  Property,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { telegramCommons } from '../common';
import { telegramBotAuth } from '../..';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { SAMPLE_UPDATE, sampleUpdatesFor, TelegramUpdate } from './sample-updates';

const UPDATE_TYPE_OPTIONS = [
  { label: 'Message', value: 'message' },
  { label: 'Edited Message', value: 'edited_message' },
  { label: 'Channel Post', value: 'channel_post' },
  { label: 'Edited Channel Post', value: 'edited_channel_post' },
  { label: 'Inline Button Tap', value: 'callback_query' },
  { label: 'Inline Query', value: 'inline_query' },
  { label: 'Chosen Inline Result', value: 'chosen_inline_result' },
  { label: 'Poll', value: 'poll' },
  { label: 'Poll Answer', value: 'poll_answer' },
  { label: 'My Chat Member', value: 'my_chat_member' },
  { label: 'Chat Member', value: 'chat_member' },
  { label: 'Chat Join Request', value: 'chat_join_request' },
];

const updateTypesDescription =
  'Empty receives every update except Chat Member and reactions.';

const triggerNotesDescription = `**One webhook per bot.** Publishing another flow with this bot token stops this one. Turning this flow off after that leaves the newer one running. Use one flow per bot and branch on the update type.

After publishing, Retest shows an example of each chosen type. Test before publishing to load real updates.`;

const WEBHOOK_SECRET_STORE_KEY = 'telegram_webhook_secret_token';

const WEBHOOK_BOT_ID_STORE_KEY = 'telegram_webhook_bot_id';

const TELEGRAM_SECRET_HEADER = 'x-telegram-bot-api-secret-token';

const MAX_TEST_UPDATES = 5;

export const telegramNewMessage = createTrigger({
  auth: telegramBotAuth,
  name: 'new_telegram_message',
  classification: 'READ',
  displayName: 'New Update',
  description:
    'Triggers when the bot receives a Telegram update (message, callback query, poll answer, etc.).',
  aiMetadata: { description: 'Fires when the bot receives any selected Telegram update, including new or edited messages, channel posts, inline-button callback queries, poll answers, and chat-member changes. Represents a single inbound update event; since Telegram allows only one webhook per bot token, this one trigger covers all chosen update types for that bot.' },
  props: {
    trigger_notes: Property.MarkDown({
      value: triggerNotesDescription,
      variant: MarkdownVariant.WARNING,
    }),
    update_types: Property.StaticMultiSelectDropdown({
      displayName: 'Update Types',
      description: updateTypesDescription,
      required: false,
      options: { options: UPDATE_TYPE_OPTIONS },
    }),
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: SAMPLE_UPDATE,
  async onEnable(context) {
    const allowedUpdates = context.propsValue.update_types ?? [];
    const botToken = context.auth.secret_text;
    const botId = botIdOf(botToken);
    const keptSecret =
      context.isRepublish === true
        ? await getSecretOfBot({ store: context.store, botId })
        : null;
    if (keptSecret === null) {
      await context.store.delete(WEBHOOK_BOT_ID_STORE_KEY);
    }
    const secretToken = keptSecret ?? randomBytes(32).toString('hex');
    await context.store.put(WEBHOOK_SECRET_STORE_KEY, secretToken);
    await telegramCommons.subscribeWebhook(botToken, context.webhookUrl, {
      allowed_updates: allowedUpdates,
      drop_pending_updates: keptSecret === null,
      secret_token: secretToken,
    });
    if (botId !== undefined) {
      await context.store.put(WEBHOOK_BOT_ID_STORE_KEY, botId);
    }
  },
  async onDisable(context) {
    const botToken = context.auth.secret_text;
    try {
      const registeredUrl = await telegramCommons.getWebhookUrl({ botToken });
      if (registeredUrl && pathOf(registeredUrl) === pathOf(context.webhookUrl)) {
        await telegramCommons.unsubscribeWebhook(botToken);
      }
    } finally {
      if (context.isRepublish !== true) {
        await context.store.delete(WEBHOOK_SECRET_STORE_KEY);
        await context.store.delete(WEBHOOK_BOT_ID_STORE_KEY);
      }
    }
  },
  async run(context) {
    const expectedSecret = await context.store.get<string>(WEBHOOK_SECRET_STORE_KEY);
    if (
      expectedSecret &&
      !secretTokenMatches({
        expected: expectedSecret,
        received: context.payload.headers[TELEGRAM_SECRET_HEADER],
      })
    ) {
      return [];
    }
    return [context.payload.body];
  },
  async test(context) {
    const botToken = context.auth.secret_text;
    const updateTypes = context.propsValue.update_types ?? [];
    if (await telegramCommons.getWebhookUrl({ botToken })) {
      return sampleUpdatesFor(updateTypes);
    }
    return await getLatestUpdates({ botToken, updateTypes });
  },
});

function pathOf(url: string): string {
  return URL.canParse(url) ? new URL(url).pathname : url;
}

function botIdOf(botToken: string): string | undefined {
  return /^(\d+):/.exec(botToken.trim())?.[1];
}

async function getSecretOfBot({
  store,
  botId,
}: {
  store: Store;
  botId: string | undefined;
}): Promise<string | null> {
  if (botId === undefined) {
    return null;
  }
  const storedBotId = await store.get<string>(WEBHOOK_BOT_ID_STORE_KEY);
  return storedBotId === botId ? await store.get<string>(WEBHOOK_SECRET_STORE_KEY) : null;
}

async function getLatestUpdates({
  botToken,
  updateTypes,
}: {
  botToken: string;
  updateTypes: string[];
}): Promise<TelegramUpdate[]> {
  const response = await httpClient.sendRequest<GetUpdatesResponse>({
    method: HttpMethod.POST,
    url: telegramCommons.buildMethodUrl({ botToken, methodName: 'getUpdates' }),
    body: {
      offset: -100,
      limit: 100,
      allowed_updates: updateTypes,
    },
  });
  return response.body.result
    .filter(
      (update) => updateTypes.length === 0 || updateTypes.some((type) => type in update)
    )
    .slice(-MAX_TEST_UPDATES);
}

function secretTokenMatches({
  expected,
  received,
}: {
  expected: string;
  received: string | undefined;
}): boolean {
  if (!received) {
    return false;
  }
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

type GetUpdatesResponse = {
  ok: boolean;
  result: TelegramUpdate[];
};
