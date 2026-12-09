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
  description: 'Triggers as soon as a blog post goes live: created as published, or changed from draft to published. Requires Total CMS Pro, 3.7.0 or later.',
  aiMetadata: {
    description:
      'Fires once when a post in a Total CMS blog collection becomes public: either it is created with Draft off, or an existing draft is saved with Draft off. Gives the full post (content included). Later edits to a published post do not fire. The site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    collections: totalcmsProps.collections({ displayName: 'Blogs', description: 'The blog collections to watch.', required: true, schemas: ['blog'] }),
    send_through_job_queue: totalcmsProps.sendThroughJobQueue(),
  },
  sampleData: totalcmsSamples.blogPost,
  outputSchema: totalcmsOutputSchemas.blogPost,
  async onEnable(context) {
    const blogs = context.propsValue.collections ?? [];
    if (blogs.length === 0) {
      throw new Error('Pick at least one blog to watch.');
    }
    await totalcmsWebhooks.enable({
      auth: context.auth,
      store: context.store,
      webhookUrl: context.webhookUrl,
      name: 'Blog Post Published',
      events: [totalcmsWebhooks.CREATED, totalcmsWebhooks.UPDATED],
      collections: blogs,
      instant: context.propsValue.send_through_job_queue !== true,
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
      collections: context.propsValue.collections ?? [],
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
