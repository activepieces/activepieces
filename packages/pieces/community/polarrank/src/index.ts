import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addKeywordsAction } from './lib/actions/add-keywords';
import { approveArticleAction } from './lib/actions/approve-article';
import { getArticleAction } from './lib/actions/get-article';
import { listArticlesAction } from './lib/actions/list-articles';
import { publishArticleAction } from './lib/actions/publish-article';
import { saveKnowledgeAction } from './lib/actions/save-knowledge';
import { writeArticleAction } from './lib/actions/write-article';
import { polarRankAuth } from './lib/auth';
import { POLAR_RANK_BASE_URL } from './lib/common/client';
import { newPublishedArticleTrigger } from './lib/triggers/new-published-article';

export const polarrank = createPiece({
  displayName: 'Polar Rank',
  description:
    'Writes, fact-checks and publishes SEO articles for your site, and tracks how it shows up in Google and AI assistants.',
  auth: polarRankAuth,
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://polarrank.ai/icon-512.png',
  categories: [PieceCategory.MARKETING, PieceCategory.CONTENT_AND_FILES],
  authors: ['antoinersx'],
  actions: [
    writeArticleAction,
    addKeywordsAction,
    saveKnowledgeAction,
    listArticlesAction,
    getArticleAction,
    approveArticleAction,
    publishArticleAction,
    createCustomApiCallAction({
      baseUrl: () => POLAR_RANK_BASE_URL,
      auth: polarRankAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [newPublishedArticleTrigger],
});
