import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { dripAuth } from '../auth';
import { dripCommon } from '../common';
import { dripSamples } from '../common/samples';
import { dripWebhook } from '../common/webhook';
import { dripOutputSchemas } from '../output-schemas';

const STORE_KEY = 'drip_subscribed_to_campaign_trigger';
const EVENT = 'subscriber.subscribed_to_campaign';

export const dripSubscribedToCampaignEvent = createTrigger({
  auth: dripAuth,
  name: 'subscribed_to_campaign',
  classification: 'READ',
  displayName: 'Subscribed to Email Series',
  description: 'Triggers when a subscriber subscribes to an Email Series.',
  aiMetadata: {
    description: 'Fires when a subscriber is subscribed to an Email Series Campaign in the selected Drip account (Drip event subscriber.subscribed_to_campaign), optionally only for one campaign; data.properties has campaign_id and campaign_name.',
  },
  props: {
    account_id: dripCommon.account_id,
    campaign_id: dripCommon.campaign_id({ required: false, description: 'Empty: every email series.' }),
  },
  propertyGroups: [
    { key: 'account', display: 'section', label: 'Account', icon: 'users', props: ['account_id'] },
    { key: 'filter', display: 'section', label: 'Filter', icon: 'filter', props: ['campaign_id'] },
  ],
  sampleData: dripSamples.event({ name: EVENT, properties: { campaign_id: '123456', campaign_name: 'Welcome series' } }),
  outputSchema: dripOutputSchemas.campaignEvent,
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    await dripWebhook.enable({
      token: context.auth.secret_text,
      accountId: context.propsValue.account_id,
      webhookUrl: context.webhookUrl,
      store: context.store,
      storeKey: STORE_KEY,
      event: EVENT,
    });
  },
  async onDisable(context) {
    await dripWebhook.disable({ token: context.auth.secret_text, store: context.store, storeKey: STORE_KEY });
  },
  async run(context) {
    return dripWebhook.handle({
      token: context.auth.secret_text,
      store: context.store,
      storeKey: STORE_KEY,
      event: EVENT,
      payload: context.payload,
      matches: (body) => campaignMatches({ expected: context.propsValue.campaign_id, body }),
    });
  },
});

function campaignMatches({ expected, body }: { expected: unknown; body: Record<string, unknown> }): boolean {
  if (expected === undefined || expected === null || String(expected).trim() === '') {
    return true;
  }
  return String(dripWebhook.propertiesOf(body)['campaign_id'] ?? '') === String(expected).trim();
}
