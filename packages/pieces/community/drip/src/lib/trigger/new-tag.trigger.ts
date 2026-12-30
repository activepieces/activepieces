import { Property, createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { dripAuth } from '../auth';
import { dripCommon } from '../common';
import { dripSamples } from '../common/samples';
import { dripWebhook } from '../common/webhook';
import { dripOutputSchemas } from '../output-schemas';

const STORE_KEY = 'drip_tag_applied_to_subscriber_trigger';
const EVENT = 'subscriber.applied_tag';

export const dripTagAppliedEvent = createTrigger({
  auth: dripAuth,
  name: 'tag_applied_to_subscribers',
  classification: 'READ',
  displayName: 'Tag Applied',
  description: 'Triggers when a tag is applied to a subscriber.',
  aiMetadata: {
    description: 'Fires when a tag is applied to a subscriber in the selected Drip account (Drip event subscriber.applied_tag), optionally only for one tag; the payload has the subscriber and the tag in data.properties.tag.',
  },
  props: {
    account_id: dripCommon.account_id,
    tag: Property.ShortText({ displayName: 'Tag', description: 'Not case-sensitive. Empty: every tag.', placeholder: 'Customer', required: false }),
  },
  propertyGroups: [
    { key: 'account', display: 'section', label: 'Account', icon: 'users', props: ['account_id'] },
    { key: 'filter', display: 'section', label: 'Filter', icon: 'filter', props: ['tag'] },
  ],
  sampleData: dripSamples.event({ name: EVENT, properties: { tag: 'Customer' } }),
  outputSchema: dripOutputSchemas.tagEvent,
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
      matches: (body) => dripWebhook.textMatches({ expected: context.propsValue.tag, actual: dripWebhook.propertiesOf(body)['tag'] }),
    });
  },
});
