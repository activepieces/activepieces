import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks } from '../common/webhooks';
import { totalcmsSamples } from './samples';

export const updatedObjectInstantTrigger = createTrigger({
  auth: cmsAuth,
  name: 'updated_object_instant',
  classification: 'READ',
  displayName: 'Updated Object (Instant)',
  description: 'Triggers as soon as an object in one of the collections you pick is changed. Requires Total CMS Pro, 3.7.0 or later.',
  aiMetadata: {
    description:
      'Fires each time an object in a Total CMS collection is saved with changes, with its current fields. Every save gives its own event; new and deleted objects do not. Works for any collection, but the site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint.',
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
      name: 'Updated Object',
      events: [totalcmsWebhooks.UPDATED],
      collections: context.propsValue.collections ?? [],
      instant: context.propsValue.send_through_job_queue !== true,
    });
  },
  async onDisable(context) {
    await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
  },
  async run(context) {
    const event = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
    if (event === null || event.event !== totalcmsWebhooks.UPDATED || event.object === null) {
      return [];
    }
    return [{ collection: event.collection, ...event.object }];
  },
  async test(context) {
    return totalcmsWebhooks.sample({ auth: context.auth, collections: context.propsValue.collections ?? [], keep: () => true });
  },
});
