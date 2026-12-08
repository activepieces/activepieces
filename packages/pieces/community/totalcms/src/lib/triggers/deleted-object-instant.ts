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
  description: 'Triggers as soon as an object is deleted from a collection. Needs Total CMS Pro with event webhooks.',
  aiMetadata: {
    description:
      'Fires once for each object deleted from a Total CMS collection, with the fields it had just before it was deleted. The site must support event webhooks and the API key must allow the Webhooks endpoint.',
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
      events: [totalcmsWebhooks.DELETED],
      collection: context.propsValue.collection,
      instant: context.propsValue.send_during_save === true,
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
    return totalcmsWebhooks.sample({ auth: context.auth, collection: context.propsValue.collection, keep: () => true });
  },
});
