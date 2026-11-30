import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { xpostAuth } from './lib/auth';
import { createPost } from './lib/actions/create-post';
import { getPost } from './lib/actions/get-post';
import { listPosts } from './lib/actions/list-posts';
import { deletePost } from './lib/actions/delete-post';
import { listAccounts } from './lib/actions/list-accounts';
import { getPostMetrics } from './lib/actions/get-post-metrics';
import { xpostClient } from './lib/common/client';
import { postPublished } from './lib/triggers/post-published';
import { postFailed } from './lib/triggers/post-failed';

export const xpost = createPiece({
  displayName: 'xpost',
  description:
    'Post and schedule to X, Instagram, LinkedIn, Facebook, TikTok, YouTube, Threads, Bluesky and Pinterest at once, with a delivery receipt for every account.',
  auth: xpostAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/xpost.png',
  categories: [PieceCategory.MARKETING],
  authors: ['vladkorzinin'],
  actions: [
    createPost,
    getPost,
    listPosts,
    deletePost,
    listAccounts,
    getPostMetrics,
    createCustomApiCallAction({
      baseUrl: () => xpostClient.apiUrl,
      auth: xpostAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [postPublished, postFailed],
});
