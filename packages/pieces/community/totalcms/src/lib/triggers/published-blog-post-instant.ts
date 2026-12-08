import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks, TotalCmsEvent } from '../common/webhooks';
import { totalcmsOutputSchemas } from '../output-schemas';
import { totalcmsSamples } from './samples';

export const publishedBlogPostInstantTrigger = createTrigger({
  auth: cmsAuth,
  name: 'published_blog_post_instant',
  classification: 'READ',
  displayName: 'Blog Post Published (Instant)',
  description: 'Triggers as soon as a blog post goes live: created as published, or changed from draft to published. Needs Total CMS Pro with event webhooks.',
  aiMetadata: {
    description:
      'Fires once when a post in a Total CMS blog collection becomes public: either it is created with Draft off, or an existing draft is saved with Draft off. Gives the full post (content included). Later edits to a published post do not fire. The site must support event webhooks and the API key must allow the Webhooks endpoint.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    collection: totalcmsProps.collection({ displayName: 'Blog', description: 'The blog collection to watch.', schemas: ['blog'] }),
    send_during_save: totalcmsProps.sendDuringSave(),
  },
  sampleData: totalcmsSamples.blogPost,
  outputSchema: totalcmsOutputSchemas.blogPost,
  async onEnable(context) {
    await totalcmsWebhooks.enable({
      auth: context.auth,
      store: context.store,
      webhookUrl: context.webhookUrl,
      events: [totalcmsWebhooks.CREATED, totalcmsWebhooks.UPDATED],
      collection: context.propsValue.collection,
      instant: context.propsValue.send_during_save === true,
    });
  },
  async onDisable(context) {
    await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
  },
  async run(context) {
    const event = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
    if (event === null || event.object === null || !wentLive(event)) {
      return [];
    }
    return [{ collection: event.collection, ...event.object }];
  },
  async test(context) {
    return totalcmsWebhooks.sample({
      auth: context.auth,
      collection: context.propsValue.collection,
      keep: (post) => post['draft'] !== true,
    });
  },
});

function wentLive(event: TotalCmsEvent): boolean {
  if (event.object === null || event.object['draft'] === true) {
    return false;
  }
  if (event.event === totalcmsWebhooks.CREATED) {
    return true;
  }
  return event.event === totalcmsWebhooks.UPDATED && event.previous !== null && event.previous['draft'] === true;
}
