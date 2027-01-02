import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi, PolarRankArticle } from '../common/client';
import { polarRankProps } from '../common/props';

export const getArticleAction = createAction({
  auth: polarRankAuth,
  name: 'get_article',
  classification: 'READ',
  displayName: 'Get Article',
  description: 'Gets an article, its status and optionally its content.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get one Polar Rank article by ID, with its status and, when requested, its Markdown and HTML content. Use it to check whether an article started with "Write an Article" is ready (status review).',
    idempotent: true,
  },
  props: {
    articleId: polarRankProps.articleId,
    includeContent: Property.Checkbox({
      displayName: 'Include Content',
      description: 'Return the article body as Markdown and HTML.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const data = await polarRankApi.request<{ article: PolarRankArticle }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: `/articles/${encodeURIComponent(context.propsValue.articleId)}`,
      queryParams: {
        include_content: context.propsValue.includeContent === false ? 'false' : 'true',
      },
    });
    return data.article;
  },
});
