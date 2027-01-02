import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const publishArticleAction = createAction({
  auth: polarRankAuth,
  name: 'publish_article',
  classification: 'WRITE',
  displayName: 'Publish Article',
  description:
    "Publishes an article now to the site's connected integrations (WordPress, Shopify, Webflow, Framer, webhook and others) and its hosted blog.",
  audience: 'both',
  aiMetadata: {
    description:
      "Publish a Polar Rank article immediately to every publishing integration connected to its site and to the hosted blog. A retry may publish to the integrations again.",
    idempotent: false,
  },
  props: {
    articleId: polarRankProps.articleId,
  },
  async run(context) {
    const data = await polarRankApi.request<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/articles/${encodeURIComponent(context.propsValue.articleId)}/publish`,
    });
    return { article_id: context.propsValue.articleId, ...data };
  },
});
