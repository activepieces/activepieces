import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, OAuth2PropertyValue, PieceCategory } from '@activepieces/pieces-framework';
import { publishPost } from './lib/actions/publish-post';
import { deletePost, editCaption, getPostStats, hideComment, replyToComment } from './lib/actions/post-actions';
import { FFA_API, footballFanAuth } from './lib/common';
import { newComment, newGift, newPost } from './lib/triggers/events';

export const footballFan = createPiece({
  displayName: 'Football Fan',
  description: 'The football app where fans play, post and earn. Publish posts, reply to comments and act on new comments and gifts.',
  auth: footballFanAuth,
  minimumSupportedRelease: '0.96.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/football-fan.png',
  authors: ['footballfan'],
  categories: [PieceCategory.MARKETING, PieceCategory.COMMUNICATION],
  actions: [
    publishPost,
    editCaption,
    deletePost,
    replyToComment,
    hideComment,
    getPostStats,
    createCustomApiCallAction({
      auth: footballFanAuth,
      baseUrl: () => FFA_API,
      authMapping: async (auth) => ({ Authorization: `Bearer ${(auth as OAuth2PropertyValue).access_token}` }),
    }),
  ],
  triggers: [newPost, newComment, newGift],
});
