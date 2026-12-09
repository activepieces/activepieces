import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks } from '../common/webhooks';
import { totalcmsSamples } from './samples';

export const deletedObjectInstantTrigger = createTrigger({
  auth: cmsAuth,
  name: 'deleted_object_instant',
  classification: 'READ',
  displayName: 'Deleted Object (Instant)',
  description: 'Triggers as soon as an object is deleted from one of the collections you pick. Requires Total CMS Pro, 3.7.0 or later.',
  aiMetadata: {
    description:
      'Fires once for each object deleted from a Total CMS collection, with the fields it had just before it was deleted. The site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint.',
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
      name: 'Deleted Object',
      events: [totalcmsWebhooks.DELETED],
      collections: context.propsValue.collections ?? [],
      instant: context.propsValue.send_through_job_queue !== true,
    });
  },
  async onDisable(context) {
    await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
  },
  async run(context) {
    const event = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
    if (event === null || event.event !== totalcmsWebhooks.DELETED) {
      return [];
    }
    return [{ collection: event.collection, id: event.id, ...event.previous }];
  },
  async test(context) {
    return totalcmsWebhooks.sample({ auth: context.auth, collections: context.propsValue.collections ?? [], keep: () => true });
  },
});
