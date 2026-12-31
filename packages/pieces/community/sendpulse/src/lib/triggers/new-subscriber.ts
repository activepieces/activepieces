import { createTrigger, OutputSchema, TriggerStrategy } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { epochToIso, parseMailingListId, readWebhookEvents, readWebhookEmail } from '../common/client';
import { webhookMailingListDropdown } from '../common/props';
import { disableWebhook, enableWebhook } from '../common/webhooks';

const WEBHOOK_ACTION = 'new_emails';

const sampleData = {
  id: 'subscriber@example.com_1496827625',
  email: 'subscriber@example.com',
  mailingListId: '123456',
  source: 'subscription form',
  variables: {
    name: 'John Doe',
  },
  addedAt: '2017-06-07T09:27:05.000Z',
  timestamp: '1496827625',
};

const outputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Event ID' },
    { key: 'email', label: 'Email', format: 'email' },
    { key: 'mailingListId', label: 'Mailing List ID' },
    { key: 'source', label: 'Source' },
    { key: 'variables', label: 'Variables' },
    { key: 'addedAt', label: 'Added At', format: 'datetime' },
    { key: 'timestamp', label: 'Unix Timestamp' },
  ],
};

export const newSubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'new_subscriber',
  classification: 'READ',
  displayName: 'New Subscriber',
  description: 'Fires when a subscriber is added to the mailing list. SendPulse allows only one flow with this trigger per account.',
  aiMetadata: {
    description: 'Fires when a new email contact is added to the selected SendPulse mailing list (address book), via any source such as a subscription form or import. Each event represents one newly added subscriber and includes their email, source, and variables.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    mailingListId: webhookMailingListDropdown,
  },
  outputSchema,
  async onEnable(context) {
    parseMailingListId(context.propsValue.mailingListId);
    await enableWebhook({ auth: context.auth.props, store: context.store, url: context.webhookUrl, action: WEBHOOK_ACTION });
  },

  async onDisable(context) {
    await disableWebhook({ auth: context.auth.props, store: context.store });
  },

  async run(context) {
    const listId = parseMailingListId(context.propsValue.mailingListId);
    return readWebhookEvents(context.payload.body)
      .filter((item) => item['event'] === WEBHOOK_ACTION && String(item['book_id']) === listId)
      .map((item) => {
        const email = readWebhookEmail(item);
        const timestamp = item['timestamp'] === undefined || item['timestamp'] === null ? '' : String(item['timestamp']);
        return {
          id: `${email}_${timestamp}`,
          email,
          mailingListId: String(item['book_id']),
          source: item['source'] ?? null,
          variables: item['variables'] ?? {},
          addedAt: epochToIso(item['timestamp']),
          timestamp,
        };
      });
  },

  async test() {
    return [sampleData];
  },

  sampleData,
});
