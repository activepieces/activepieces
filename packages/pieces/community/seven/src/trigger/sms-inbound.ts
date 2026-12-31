import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { callSevenApi } from '../common';
import { sevenAuth } from '../lib/auth';
import { HttpMethod } from '@activepieces/pieces-common';

interface SubscribeHookResponse {
  id: number | null;
  success: boolean;
}

interface UnsubscribeHookResponse {
  success: boolean;
}

interface SevenWebhookInformation {
  webhookId: number;
}

const triggerNameInStore = 'seven_new_sms_trigger';

export const smsInbound = createTrigger({
  auth: sevenAuth,
  description: 'Triggers when one of your seven numbers receives an SMS.',
  aiMetadata: {
    description: 'Fires when an inbound SMS is received at the seven gateway (a mobile-originated sms_mo event), delivering the incoming message. Can optionally be limited to messages sent to one of your seven numbers.',
  },
  displayName: 'New Incoming SMS',
  name: 'new_incoming_sms',
  classification: 'READ',
  props: {
    from: Property.ShortText({
      displayName: 'Receiving Number',
      description: 'Only SMS sent to this seven number, in international format without +.',
      placeholder: '49176123456789',
      required: false
    })
  },
  sampleData: {
    data: {
      id: '681590',
      sender: 'SMS',
      system: '491771783130',
      text: 'Hello. I am an example for demonstrating a webhook payload.',
      time: '1605878104'
    },
    webhook_event: 'sms_mo',
    webhook_timestamp: '2020-12-02 11:55:44'
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    const { from = '' } = context.propsValue;
    const { body } = await callSevenApi<SubscribeHookResponse>({
      body: {
        event_filter: from,
        event_type: 'sms_mo',
        target_url: context.webhookUrl
      },
      method: HttpMethod.POST
    }, 'hooks', context.auth.secret_text);

    if (!body.success) return;

    await context.store?.put<SevenWebhookInformation>(triggerNameInStore, {
      webhookId: body.id!
    });
  },
  async onDisable(context) {
    const info = await context.store?.get<SevenWebhookInformation>(triggerNameInStore);
    if (!info) return;

    const { body } = await callSevenApi<UnsubscribeHookResponse>({
      body: {
        action: 'unsubscribe',
        id: info.webhookId
      },
      method: HttpMethod.POST
    }, 'hooks', context.auth.secret_text);

    if (!body.success) return;

    await context.store.put(triggerNameInStore, null);
  },
  async run(context) {
    return [context.payload.body];
  }
});
