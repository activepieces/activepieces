import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { sendpulseApiCall } from '../common/client';
import { mailingListDropdown } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';

export const newUnsubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'new_unsubscriber',
  classification: 'READ',
  displayName: 'New Unsubscriber',
  description: 'Fires when a subscriber unsubscribes from the mailing list.',
  aiMetadata: {
    description: 'Fires when a contact unsubscribes from the selected SendPulse mailing list (address book). Each event represents one unsubscribe and includes the email, the reason if provided, and whether they opted out of all lists.',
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
          actions: ['unsubscribe'],
        },
      });

      if (webhookResponse.success && webhookResponse.data?.length > 0) {
        const webhook = webhookResponse.data.find(w => w.action === 'unsubscribe');
        if (webhook) {
          await context.store.put('webhook_id', webhook.id);
          await context.store.put('mailing_list_id', mailingListId);
        }
      } else {
        throw new Error('Failed to create webhook');
      }
    } catch (error) {
      throw new Error(`Failed to enable unsubscriber trigger: ${error instanceof Error ? error.message : String(error)}`);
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
      if (item['event'] === 'unsubscribe' && String(item['book_id']) === String(storedListId)) {
        results.push({
          id: `${String(item['email'])}_${String(item['timestamp'])}`,
          email: item['email'],
          mailingListId: item['book_id'],
          taskId: item['task_id'],
          fromAll: item['from_all'] === '1',
          reason: item['reason'] || 'No reason provided',
          categories: item['categories'] || '',
          unsubscribedAt: timestampIso({ timestamp: item['timestamp'] }),
          timestamp: item['timestamp'],
        });
      }
    }

    return results;
  },

  async test() {
    return [
      {
        id: 'test-unsubscribe@example.com_1496827872',
        email: 'test-unsubscribe@example.com',
        mailingListId: '123456',
        taskId: '3668141',
        fromAll: true,
        reason: 'User clicked unsubscribe link',
        categories: '',
        unsubscribedAt: new Date().toISOString(),
        timestamp: '1496827872',
      },
    ];
  },

  sampleData: {
    id: 'unsub@example.com_1496827872',
    email: 'unsub@example.com',
    mailingListId: '123456',
    taskId: '3668141',
    fromAll: false,
    reason: 'Manual unsubscribe',
    categories: 'newsletter',
    unsubscribedAt: '2023-06-01T12:30:00.000Z',
    timestamp: '1496827872',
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
