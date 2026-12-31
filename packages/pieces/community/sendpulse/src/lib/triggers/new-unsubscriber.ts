import { createTrigger, OutputSchema, TriggerStrategy } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { epochToIso, parseMailingListId, readWebhookEvents, readWebhookEmail } from '../common/client';
import { webhookMailingListDropdown } from '../common/props';
import { disableWebhook, enableWebhook } from '../common/webhooks';

const WEBHOOK_ACTION = 'unsubscribe';

const sampleData = {
  id: 'unsub@example.com_1496827872',
  email: 'unsub@example.com',
  mailingListId: '123456',
  taskId: '3668141',
  fromAll: false,
  reason: 'Manual unsubscribe',
  categories: 'newsletter',
  unsubscribedAt: '2017-06-07T09:31:12.000Z',
  timestamp: '1496827872',
};

const outputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Event ID' },
    { key: 'email', label: 'Email', format: 'email' },
    { key: 'mailingListId', label: 'Mailing List ID' },
    { key: 'taskId', label: 'Campaign Task ID' },
    { key: 'fromAll', label: 'Unsubscribed From All', format: 'boolean' },
    { key: 'reason', label: 'Reason' },
    { key: 'categories', label: 'Categories' },
    { key: 'unsubscribedAt', label: 'Unsubscribed At', format: 'datetime' },
    { key: 'timestamp', label: 'Unix Timestamp' },
  ],
};

export const newUnsubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'new_unsubscriber',
  classification: 'READ',
  displayName: 'New Unsubscriber',
  description: 'Fires when a subscriber unsubscribes from the mailing list. SendPulse allows only one flow with this trigger per account.',
  aiMetadata: {
    description: 'Fires when a contact unsubscribes from the selected SendPulse mailing list (address book). Each event represents one unsubscribe and includes the email, the reason if provided, and whether they opted out of all lists.',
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
        const reason = item['reason'];
        return {
          id: `${email}_${timestamp}`,
          email,
          mailingListId: String(item['book_id']),
          taskId: item['task_id'] === undefined || item['task_id'] === null ? null : String(item['task_id']),
          fromAll: String(item['from_all']) === '1' || item['from_all'] === true,
          reason: typeof reason === 'string' && reason.length > 0 ? reason : 'No reason provided',
          categories: typeof item['categories'] === 'string' ? item['categories'] : '',
          unsubscribedAt: epochToIso(item['timestamp']),
          timestamp,
        };
      });
  },

  async test() {
    return [sampleData];
  },

  sampleData,
});
