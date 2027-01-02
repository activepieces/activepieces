import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

const props = {
  site: polarRankProps.site,
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof polarRankAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const articles = await polarRankApi.listArticles({
      apiKey: auth.secret_text,
      siteId: propsValue.site,
      status: 'published',
    });
    return articles.flatMap((article) => {
      const publishedAt = article.published_at ? Date.parse(article.published_at) : NaN;
      return Number.isFinite(publishedAt)
        ? [{ epochMilliSeconds: publishedAt, data: article }]
        : [];
    });
  },
};

export const newPublishedArticleTrigger = createTrigger({
  auth: polarRankAuth,
  name: 'new_published_article',
  classification: 'READ',
  displayName: 'New Published Article',
  description: 'Triggers when an article is published on the selected site.',
  aiMetadata: {
    description:
      'Fires once for each article that gets published on the selected Polar Rank site, with the article metadata.',
  },
  props,
  sampleData: {
    id: '2b1f6a3e-6f0c-4f7e-9a59-1c7f3f2d9b10',
    site_id: '7d0c1b8e-3a52-4c1b-8f3e-5b6f0e9a2c44',
    keyword: 'best crm for small law firms',
    title: 'The Best CRM for Small Law Firms in 2026',
    slug: 'best-crm-for-small-law-firms',
    status: 'published',
    progress: null,
    error: null,
    meta_title: 'Best CRM for Small Law Firms (2026)',
    meta_description: 'We compared the CRMs small law firms use most, on price, intake and billing.',
    cover_image_url: 'https://polarrank.ai/covers/best-crm-for-small-law-firms.png',
    scheduled_for: null,
    published_at: '2026-12-01T09:00:00.000Z',
    created_at: '2026-11-30T15:24:11.000Z',
    word_count: 1850,
    tags: ['crm', 'legal'],
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return pollingHelper.poll(polling, context);
  },
});
