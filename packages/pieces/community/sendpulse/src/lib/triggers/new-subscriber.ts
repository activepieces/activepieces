import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { sendpulseApiCall } from '../common/client';
import { mailingListDropdown } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';

export const newSubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'new_subscriber',
  classification: 'READ',
  displayName: 'New Subscriber',
  description: 'Fires when a subscriber is added to the mailing list.',
  aiMetadata: {
    description: 'Fires when a new email contact is added to the selected SendPulse mailing list (address book), via any source such as a subscription form or import. Each event represents one newly added subscriber and includes their email, source, and variables.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    mailingListId: mailingListDropdown,
  },

  async onEnable(context) {
    const { mailingListId } = context.propsValue;
    
    try {
      const webhookResponse = await sendpulseApiCall<{
        success: boolean;
        data: Array<{ id: number; action: string; url: string }>;
      }>({
        method: HttpMethod.POST,
        auth: context.auth.props,
        resourceUri: '/v2/email-service/webhook',
        body: {
          url: context.webhookUrl,
          actions: ['new_emails'],
        },
      });

      if (webhookResponse.success && webhookResponse.data?.length > 0) {
        const webhook = webhookResponse.data.find(w => w.action === 'new_emails');
        if (webhook) {
          await context.store.put('webhook_id', webhook.id);
          await context.store.put('mailing_list_id', mailingListId);
        }
      } else {
        throw new Error('Failed to create webhook');
      }
    } catch (error) {
      throw new Error(`Failed to enable new subscriber trigger: ${error instanceof Error ? error.message : String(error)}`);
    }
  },

  async onDisable(context) {
    try {
      const webhookId = await context.store.get('webhook_id');
      
      if (webhookId) {
        await sendpulseApiCall({
          method: HttpMethod.DELETE,
          auth: context.auth.props,
          resourceUri: `/v2/email-service/webhook/${webhookId}`,
        });
        
        await context.store.delete('webhook_id');
        await context.store.delete('mailing_list_id');
      }
    } catch (error) {
      console.warn('Failed to delete webhook during disable:', error);
    }
  },

  async run(context) {
    const storedListId = await context.store.get('mailing_list_id');
    
    const results = [];

    for (const item of payloadRecords({ body: context.payload.body })) {
      if (item['event'] === 'new_emails' && String(item['book_id']) === String(storedListId)) {
        results.push({
          id: `${String(item['email'])}_${String(item['timestamp'])}`,
          email: item['email'],
          mailingListId: item['book_id'],
          source: item['source'],
          variables: item['variables'] || {},
          addedAt: timestampIso({ timestamp: item['timestamp'] }),
          timestamp: item['timestamp'],
        });
      }
    }

    return results;
  },

  async test() {
    return [
      {
        id: 'demo@example.com_1496827625',
        email: 'demo@example.com',
        mailingListId: '123456',
        source: 'address book',
        variables: {},
        addedAt: new Date().toISOString(),
        timestamp: '1496827625',
      },
    ];
  },

  sampleData: {
    id: 'subscriber@example.com_1496827625',
    email: 'subscriber@example.com',
    mailingListId: '123456',
    source: 'subscription form',
    variables: {
      name: 'John Doe',
    },
    addedAt: '2023-06-01T12:00:00.000Z',
    timestamp: '1496827625',
  },
});

function payloadRecords({ body }: { body: unknown }): Record<string, unknown>[] {
  const items: unknown[] = Array.isArray(body) ? body : [body];
  return items.flatMap((item) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? [Object.fromEntries(Object.entries(item))]
      : []
  );
}

function timestampIso({ timestamp }: { timestamp: unknown }): string {
  return new Date(parseInt(String(timestamp), 10) * 1000).toISOString();
}
