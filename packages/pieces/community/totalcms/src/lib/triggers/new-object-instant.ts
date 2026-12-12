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
  description: 'Triggers as soon as an object is added to one of the collections you pick. Requires Total CMS Pro, 3.7.0 or later.',
  aiMetadata: {
    description:
      'Fires once for each new object added to a Total CMS collection, with all its fields. Works for any collection, but the site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint. Objects added by an import are not reported.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    collections: totalcmsProps.collections({ description: 'The collections to watch. Leave empty to watch every collection; the API key must then allow GET on All Collections.', required: false }),
    send_through_job_queue: totalcmsProps.sendThroughJobQueue(),
  },
  sampleData: totalcmsSamples.object,
  async onEnable(context) {
    await totalcmsWebhooks.enable({
      auth: context.auth,
      store: context.store,
      webhookUrl: context.webhookUrl,
      name: 'New Object',
      events: [totalcmsWebhooks.CREATED],
      collections: context.propsValue.collections ?? [],
      instant: context.propsValue.send_through_job_queue !== true,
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
    return totalcmsWebhooks.sample({ auth: context.auth, collections: context.propsValue.collections ?? [], keep: () => true });
  },
});
