import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const approveArticleAction = createAction({
  auth: polarRankAuth,
  name: 'approve_article',
  classification: 'WRITE',
  displayName: 'Approve Article',
  description: 'Approves an article that is in review so it can be published.',
  audience: 'both',
  aiMetadata: {
    description:
      'Approve a Polar Rank article that is in review. Approving does not publish it; use "Publish Article" to publish now. Safe to retry.',
    idempotent: true,
  },
  props: {
    articleId: polarRankProps.articleId,
  },
  async run(context) {
    await polarRankApi.request<{ ok: boolean }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/articles/${encodeURIComponent(context.propsValue.articleId)}/approve`,
    });
    return { article_id: context.propsValue.articleId, approved: true };
  },
});
