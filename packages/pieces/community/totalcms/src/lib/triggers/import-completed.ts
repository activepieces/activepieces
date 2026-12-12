import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks } from '../common/webhooks';
import { totalcmsSamples } from './samples';

const EVENT = 'import.completed';

export const importCompletedTrigger = createTrigger({
  auth: cmsAuth,
  name: 'import_completed',
  classification: 'READ',
  displayName: 'Import Completed',
  description: 'Triggers when an import into one of the collections you pick finishes. Requires Total CMS Pro, 3.7.0 or later.',
  aiMetadata: {
    description:
      'Fires once when an import into a Total CMS collection finishes, with how many objects it wrote and the IDs it created and updated. An import does not fire the New Object or Updated Object triggers. The site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    collections: totalcmsProps.collections({ description: 'The collections to watch. Leave empty to watch every collection; the API key must then allow GET on All Collections.', required: false }),
    send_through_job_queue: totalcmsProps.sendThroughJobQueue(),
  },
  sampleData: totalcmsSamples.importCompleted,
  async onEnable(context) {
    await totalcmsWebhooks.enable({
      auth: context.auth,
      store: context.store,
      webhookUrl: context.webhookUrl,
      name: 'Import Completed',
      events: [EVENT],
      collections: context.propsValue.collections ?? [],
      instant: context.propsValue.send_through_job_queue !== true,
    });
  },
  async onDisable(context) {
    await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
  },
  async run(context) {
    const received = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
    if (received === null || received.event !== EVENT) {
      return [];
    }
    return [totalcmsWebhooks.dataOf(received)];
  },
});
