import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderSubscriberTriggerOutputSchema } from '../output-schemas';

const TOPIC = 'groups/unsubscribed';
const STORE_KEY = 'webhookId';

export const newUnsubscriberFromGroupTrigger = createTrigger({
  auth: senderAuth,
  name: 'new_unsubscriber_from_group',
  outputSchema: senderSubscriberTriggerOutputSchema,
  classification: 'READ',
  displayName: 'New Unsubscriber from Group',
  description: 'Fires when a subscriber leaves a specific group',
  aiMetadata: {
    description: 'Fires when a subscriber is removed from or unsubscribes from one specific group/list (identified by group ID) in the connected Sender account, representing that contact leaving the monitored group.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    groupId: Property.ShortText({
      displayName: 'Group ID',
      description: 'Find it with a Custom API Call to /groups (the id field).',
      placeholder: 'eZVD4w',
      required: true,
    }),
  },
  async onEnable(context) {
    const webhook = await senderApi.createWebhook({
      auth: context.auth,
      url: context.webhookUrl,
      topic: TOPIC,
      relationId: context.propsValue.groupId,
    });
    await context.store.put(STORE_KEY, webhook.id);
  },
  async onDisable(context) {
    const webhookId = await context.store.get<string>(STORE_KEY);
    if (webhookId) {
      await senderApi.deleteWebhook({ auth: context.auth, webhookId });
    }
    await context.store.delete(STORE_KEY);
  },
  async run(context) {
    return [context.payload.body];
  },
  async test() {
    return [];
  },
  sampleData: {},
});
