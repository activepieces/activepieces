import { createAction, Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const listArticlesAction = createAction({
  auth: polarRankAuth,
  name: 'list_articles',
  classification: 'SEARCH',
  displayName: 'List Articles',
  description: 'Lists the articles of a site, newest first.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the articles of a Polar Rank site, newest first, optionally filtered by status. Use "Get Article" to read one article with its content.',
    idempotent: true,
  },
  props: {
    site: polarRankProps.site,
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Only return articles with this status. Leave empty for all.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Queued', value: 'queued' },
          { label: 'Writing', value: 'generating' },
          { label: 'In review', value: 'review' },
          { label: 'Approved', value: 'approved' },
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'Published', value: 'published' },
          { label: 'Publishing failed', value: 'publish_failed' },
          { label: 'Failed', value: 'failed' },
        ],
      },
    }),
  },
  async run(context) {
    return polarRankApi.listArticles({
      apiKey: context.auth.secret_text,
      siteId: context.propsValue.site,
      status: context.propsValue.status ?? undefined,
    });
  },
});
