import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks } from '../common/webhooks';
import { totalcmsSamples } from './samples';

export const newObjectInstantTrigger = createTrigger({
  auth: cmsAuth,
  name: 'new_object_instant',
  classification: 'READ',
  displayName: 'New Object (Instant)',
  description: 'Triggers as soon as an object is added to a collection. Needs Total CMS Pro with event webhooks.',
  aiMetadata: {
    description:
      'Fires once for each new object added to a Total CMS collection, with all its fields. Works for any collection, but the site must support event webhooks and the API key must allow the Webhooks endpoint. Objects added by an import are not reported.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    collection: totalcmsProps.collection({ description: 'The collection to watch.' }),
    send_during_save: totalcmsProps.sendDuringSave(),
  },
  sampleData: totalcmsSamples.object,
  async onEnable(context) {
    await totalcmsWebhooks.enable({
      auth: context.auth,
      store: context.store,
      webhookUrl: context.webhookUrl,
      events: [totalcmsWebhooks.CREATED],
      collection: context.propsValue.collection,
      instant: context.propsValue.send_during_save === true,
    });
  },
  async onDisable(context) {
    await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
  },
  async run(context) {
    const event = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
    if (event === null || event.event !== totalcmsWebhooks.CREATED || event.object === null) {
      return [];
    }
    return [{ collection: event.collection, ...event.object }];
  },
  async test(context) {
    return totalcmsWebhooks.sample({ auth: context.auth, collection: context.propsValue.collection, keep: () => true });
  },
});
