import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addIdeaAction } from './lib/actions/add-idea';
import { createPostAction } from './lib/actions/create-post';
import { deletePostAction } from './lib/actions/delete-post';
import { findPostsAction } from './lib/actions/find-posts';
import { getPostAction } from './lib/actions/get-post';
import { publishPostNowAction } from './lib/actions/publish-post-now';
import { replyToCommentAction } from './lib/actions/reply-to-comment';
import { reschedulePostAction } from './lib/actions/reschedule-post';
import { updatePostAction } from './lib/actions/update-post';
import { uploadMediaAction } from './lib/actions/upload-media';
import { robinreachAuth } from './lib/auth';
import { robinreachApi } from './lib/common/client';
import { robinreachTriggers } from './lib/triggers/events';

export const robinreach = createPiece({
  displayName: 'RobinReach',
  description: 'Schedule and publish social media posts, and react to comments, reviews and messages.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/robinreach.png',
  categories: [PieceCategory.MARKETING],
  auth: robinreachAuth,
  authors: ['joeworkman'],
  actions: [
    createPostAction,
    uploadMediaAction,
    updatePostAction,
    publishPostNowAction,
    reschedulePostAction,
    getPostAction,
    findPostsAction,
    deletePostAction,
    replyToCommentAction,
    addIdeaAction,
    createCustomApiCallAction({
      baseUrl: () => robinreachApi.BASE_URL,
      auth: robinreachAuth,
      authMapping: async (auth) => ({ Authorization: `Bearer ${auth.secret_text}` }),
    }),
  ],
  triggers: robinreachTriggers,
});
