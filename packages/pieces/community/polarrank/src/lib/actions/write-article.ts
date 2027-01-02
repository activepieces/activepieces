import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const writeArticleAction = createAction({
  auth: polarRankAuth,
  name: 'write_article',
  classification: 'WRITE',
  displayName: 'Write an Article',
  description:
    'Starts writing a researched, fact-checked article for a keyword. Uses one article from your monthly quota.',
  audience: 'both',
  aiMetadata: {
    description:
      'Queue a new Polar Rank article for a keyword or buyer question on a site. Writing takes a few minutes; poll "Get Article" until the status is review. Each call uses one article from the monthly quota and creates a new article, so retries duplicate.',
    idempotent: false,
  },
  props: {
    site: polarRankProps.site,
    keyword: Property.ShortText({
      displayName: 'Keyword',
      description:
        'The keyword or buyer question the article should answer, e.g. "best CRM for small law firms".',
      required: true,
    }),
  },
  async run(context) {
    const data = await polarRankApi.request<{ article_id: string; status: string }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/sites/${encodeURIComponent(context.propsValue.site)}/articles/generate`,
      body: { keyword: context.propsValue.keyword },
    });
    return {
      article_id: data.article_id,
      status: data.status,
    };
  },
});
